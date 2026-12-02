import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Chats() {
  const [user, setUser] = useState(null)
  const [conversations, setConversations] = useState([])
  const [activeConversation, setActiveConversation] = useState(null)
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [profiles, setProfiles] = useState({})
  const [unreadByConversation, setUnreadByConversation] = useState({})
  const [latestMessages, setLatestMessages] = useState({})
  const [currentTime, setCurrentTime] = useState(Date.now())

  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const [viewportData, setViewportData] = useState({
    height: 0,
    offsetTop: 0,
  })

  const router = useRouter()
  const messagesContainerRef = useRef(null)
  const messageInputRef = useRef(null)
  const activeConversationRef = useRef(null)
  const conversationsRef = useRef([])

  const targetUserId = router.query.user

  activeConversationRef.current = activeConversation
  conversationsRef.current = conversations

  const unreadTotal = Object.values(unreadByConversation).reduce(
    (total, count) => total + count,
    0
  )

  // UNREAD COUNTER

  const publishUnreadCount = useCallback((count) => {
    if (typeof window === 'undefined') return

    window.dispatchEvent(
      new CustomEvent('neovoid-unread-count', {
        detail: { count },
      })
    )

    localStorage.setItem('neovoid-unread-count', String(count))
  }, [])

  const updateUnreadState = useCallback((rows) => {
    const counts = {}

    ;(rows || []).forEach((message) => {
      counts[message.conversation_id] =
        (counts[message.conversation_id] || 0) + 1
    })

    setUnreadByConversation(counts)

    const total = Object.values(counts).reduce(
      (sum, count) => sum + count,
      0
    )

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('neovoid-unread-count', {
          detail: { count: total },
        })
      )

      localStorage.setItem('neovoid-unread-count', String(total))
    }
  }, [])

  // SCROLL TO BOTTOM

  const scrollToBottom = useCallback((behavior = 'auto') => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const container = messagesContainerRef.current

        if (container) {
          container.scrollTo({
            top: container.scrollHeight,
            behavior,
          })
        }
      })
    })
  }, [])

  // AUTO RESIZE MESSAGE INPUT

  useEffect(() => {
    const textarea = messageInputRef.current
    if (!textarea) return

    textarea.style.height = 'auto'

    const maxHeight = window.matchMedia('(max-width: 700px)').matches
      ? 110
      : 140

    const nextHeight = Math.min(textarea.scrollHeight, maxHeight)

    textarea.style.height = `${nextHeight}px`
    textarea.style.overflowY =
      textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [newMessage])

  // MOBILE KEYBOARD / VISUAL VIEWPORT

  useEffect(() => {
    if (!activeConversation || typeof window === 'undefined') {
      setKeyboardOpen(false)
      document.body.classList.remove('chat-keyboard-open')
      return
    }

    const viewport = window.visualViewport
    if (!viewport) return

    const updateViewport = () => {
      const isMobile = window.matchMedia('(max-width: 700px)').matches
      const height = viewport.height
      const offsetTop = viewport.offsetTop || 0

      const keyboardVisible =
        isMobile &&
        (
          window.innerHeight - height > 120 ||
          height < window.innerHeight * 0.75
        )

      setViewportData({ height, offsetTop })
      setKeyboardOpen(keyboardVisible)

      document.body.classList.toggle(
        'chat-keyboard-open',
        keyboardVisible
      )
    }

    updateViewport()

    viewport.addEventListener('resize', updateViewport)
    viewport.addEventListener('scroll', updateViewport)
    window.addEventListener('resize', updateViewport)

    return () => {
      viewport.removeEventListener('resize', updateViewport)
      viewport.removeEventListener('scroll', updateViewport)
      window.removeEventListener('resize', updateViewport)
      document.body.classList.remove('chat-keyboard-open')
    }
  }, [activeConversation])

  // REFRESH UNREAD MESSAGES

  const refreshUnread = useCallback(async (currentUser, currentConversations) => {
    if (!currentUser) return

    const conversationIds = (currentConversations || []).map(
      (conversation) => conversation.id
    )

    if (conversationIds.length === 0) {
      updateUnreadState([])
      return
    }

    const { data, error: unreadError } = await supabase
      .from('messages')
      .select('conversation_id')
      .in('conversation_id', conversationIds)
      .eq('is_read', false)
      .neq('sender_id', currentUser.id)

    if (unreadError) {
      console.error('Unread messages error:', unreadError.message)
      return
    }

    updateUnreadState(data || [])
  }, [updateUnreadState])

  // LOAD LATEST MESSAGES

  const refreshLatestMessages = useCallback(async (currentConversations) => {
    const ids = (currentConversations || []).map(
      (conversation) => conversation.id
    )

    if (ids.length === 0) {
      setLatestMessages({})
      return
    }

    const { data, error: latestError } = await supabase
      .from('messages')
      .select('id, conversation_id, content, created_at, sender_id')
      .in('conversation_id', ids)
      .order('created_at', { ascending: false })

    if (latestError) {
      console.error('Latest messages error:', latestError.message)
      return
    }

    const latestMap = {}

    ;(data || []).forEach((message) => {
      if (!latestMap[message.conversation_id]) {
        latestMap[message.conversation_id] = message
      }
    })

    setLatestMessages(latestMap)
  }, [])

  // REFRESH CONVERSATIONS

  const refreshConversations = useCallback(async (currentUser) => {
    if (!currentUser) return

    const { data, error: conversationsError } = await supabase
      .from('conversations')
      .select('*')
      .or(
        `participant_one.eq.${currentUser.id},participant_two.eq.${currentUser.id}`
      )
      .order('updated_at', { ascending: false })

    if (conversationsError) {
      console.error('Conversations refresh error:', conversationsError.message)
      return
    }

    setConversations(data || [])

    await Promise.all([
      refreshUnread(currentUser, data || []),
      refreshLatestMessages(data || []),
    ])
  }, [refreshUnread, refreshLatestMessages])

  // MARK CONVERSATION AS READ

  const markConversationRead = useCallback(async (conversationId, currentUser) => {
    if (!conversationId || !currentUser) return

    const { error: readError } = await supabase.rpc(
      'mark_conversation_messages_read',
      {
        p_conversation_id: conversationId,
      }
    )

    if (readError) {
      console.error(
        'Не удалось отметить сообщения прочитанными:',
        readError
      )

      setError(
        'Не удалось обновить статус прочтения: ' + readError.message
      )

      return
    }

    setUnreadByConversation((previous) => {
      const updated = { ...previous }
      delete updated[conversationId]

      const total = Object.values(updated).reduce(
        (sum, count) => sum + count,
        0
      )

      publishUnreadCount(total)
      return updated
    })
  }, [publishUnreadCount])

  // INITIAL LOAD

  useEffect(() => {
    if (!router.isReady) return

    let isActive = true

    const initChats = async () => {
      setLoading(true)
      setError('')
      setActiveConversation(null)
      setMessages([])

      try {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession()

        if (!isActive) return

        const currentUser = sessionData?.session?.user

        if (sessionError || !currentUser) {
          setError('Не удалось определить пользователя')
          router.replace('/login')
          return
        }

        setUser(currentUser)

        const requestedUserId = Array.isArray(targetUserId)
          ? targetUserId[0]
          : targetUserId

        if (requestedUserId) {
          const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

          if (!uuidRegex.test(requestedUserId)) {
            setError('Некорректный ID пользователя')
            return
          }

          if (requestedUserId === currentUser.id) {
            setError('Нельзя начать чат с самим собой')
            return
          }
        }

        const {
          data: conversationsData,
          error: conversationsError,
        } = await supabase
          .from('conversations')
          .select('*')
          .or(
            `participant_one.eq.${currentUser.id},participant_two.eq.${currentUser.id}`
          )
          .order('updated_at', { ascending: false })

        if (!isActive) return

        if (conversationsError) {
          setError(
            'Не удалось загрузить чаты: ' + conversationsError.message
          )
          return
        }

        let loadedConversations = conversationsData || []

        if (requestedUserId) {
          let conversation = loadedConversations.find(
            (item) =>
              (item.participant_one === currentUser.id &&
                item.participant_two === requestedUserId) ||
              (item.participant_two === currentUser.id &&
                item.participant_one === requestedUserId)
          )

          if (!conversation) {
            const {
              data: conversationData,
              error: conversationError,
            } = await supabase.rpc('get_or_create_conversation', {
              p_user_a_id: currentUser.id,
              p_user_b_id: requestedUserId,
            })

            if (!isActive) return

            if (conversationError) {
              setError(
                'Не удалось создать чат: ' + conversationError.message
              )
              return
            }

            conversation = Array.isArray(conversationData)
              ? conversationData[0]
              : conversationData

            if (!conversation?.id) {
              setError('Не удалось получить данные диалога')
              return
            }

            if (!loadedConversations.some((item) => item.id === conversation.id)) {
              loadedConversations = [conversation, ...loadedConversations]
            }
          }
        }

        setConversations(loadedConversations)

        await refreshLatestMessages(loadedConversations)

        if (!isActive) return

        const participantIds = loadedConversations.map(
          (conversation) =>
            conversation.participant_one === currentUser.id
              ? conversation.participant_two
              : conversation.participant_one
        )

        const uniqueParticipantIds = [...new Set(participantIds)]
        const profilesMap = {}

        if (uniqueParticipantIds.length > 0) {
          const { data: profilesData, error: profilesError } =
            await supabase
              .from('profiles')
              .select('id, display_name, username, last_seen')
              .in('id', uniqueParticipantIds)

          if (!isActive) return

          if (profilesError) {
            setError(
              'Не удалось загрузить профили: ' + profilesError.message
            )
          } else {
            ;(profilesData || []).forEach((profile) => {
              profilesMap[profile.id] = profile
            })
          }
        }

        setProfiles(profilesMap)

        await refreshUnread(currentUser, loadedConversations)

        if (!isActive) return

        if (requestedUserId) {
          const conversation = loadedConversations.find(
            (item) =>
              (item.participant_one === currentUser.id &&
                item.participant_two === requestedUserId) ||
              (item.participant_two === currentUser.id &&
                item.participant_one === requestedUserId)
          )

          if (conversation) {
            setActiveConversation(conversation)
          }
        }
      } catch (unexpectedError) {
        if (isActive) {
          setError(
            'Неожиданная ошибка: ' +
            (unexpectedError?.message || 'Попробуйте позже')
          )
        }
      } finally {
        if (isActive) setLoading(false)
      }
    }

    initChats()

    return () => {
      isActive = false
    }
  }, [
    router.isReady,
    targetUserId,
    router,
    refreshUnread,
    refreshLatestMessages,
  ])

  // REFRESH ACTIVE PROFILE LAST SEEN

  const activeOtherId = activeConversation
    ? (
        activeConversation.participant_one === user?.id
          ? activeConversation.participant_two
          : activeConversation.participant_one
      )
    : null

  useEffect(() => {
    if (!activeOtherId) return

    let isActive = true

    const refreshActiveProfile = async () => {
      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('id, display_name, username, last_seen')
        .eq('id', activeOtherId)
        .maybeSingle()

      if (!isActive) return

      if (profileError) {
        console.error('Last seen refresh error:', profileError.message)
        return
      }

      if (data) {
        setProfiles((previous) => ({
          ...previous,
          [data.id]: {
            ...previous[data.id],
            ...data,
          },
        }))
      }
    }

    refreshActiveProfile()

    const interval = setInterval(refreshActiveProfile, 30000)

    return () => {
      isActive = false
      clearInterval(interval)
    }
  }, [activeOtherId])

  // UPDATE DISPLAY CLOCK

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now())
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  // SUPABASE REALTIME

  useEffect(() => {
    if (!user?.id) return

    const currentUser = user

    const channel = supabase
      .channel(`user_chats_${currentUser.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        async (payload) => {
          const message = payload.new || payload.old

          if (!message?.id) return

          if (payload.eventType === 'INSERT') {
            setLatestMessages((previous) => ({
              ...previous,
              [message.conversation_id]: message,
            }))
          }

          if (
            payload.eventType === 'INSERT' &&
            activeConversationRef.current?.id === message.conversation_id
          ) {
            setMessages((previous) => {
              if (previous.some((item) => item.id === message.id)) {
                return previous
              }

              return [...previous, message]
            })

            if (message.sender_id !== currentUser.id) {
              await markConversationRead(
                message.conversation_id,
                currentUser
              )
            }

            scrollToBottom('smooth')
          }

          await refreshUnread(
            currentUser,
            conversationsRef.current
          )
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversations',
        },
        async () => {
          await refreshConversations(currentUser)
        }
      )
      .subscribe((status, err) => {
        if (err) {
          console.error('Realtime error:', err)
        }

        if (status === 'CHANNEL_ERROR') {
          console.error('Realtime channel error')
        }

        if (status === 'TIMED_OUT') {
          console.error('Realtime connection timed out')
        }
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [
    user?.id,
    refreshUnread,
    refreshConversations,
    markConversationRead,
    scrollToBottom,
  ])

  // FETCH MESSAGES

  useEffect(() => {
    if (!activeConversation || !user) return

    let isActive = true

    const fetchMessages = async () => {
      const { data, error: messagesError } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', activeConversation.id)
        .order('created_at', { ascending: true })

      if (!isActive) return

      if (messagesError) {
        setError(
          'Не удалось загрузить сообщения: ' + messagesError.message
        )
        return
      }

      setMessages(data || [])
      scrollToBottom('auto')

      await markConversationRead(activeConversation.id, user)
    }

    fetchMessages()

    return () => {
      isActive = false
    }
  }, [activeConversation, user, scrollToBottom, markConversationRead])

  useEffect(() => {
    scrollToBottom('auto')
  }, [messages, scrollToBottom])

  // OPEN CONVERSATION

  const openConversation = async (conversation) => {
    setError('')
    setMessages([])
    setNewMessage('')
    setActiveConversation(conversation)

    if (user) {
      await markConversationRead(conversation.id, user)
    }
  }

  // BACK TO CONVERSATIONS

  const backToChats = () => {
    setActiveConversation(null)
    setMessages([])
    setNewMessage('')
    setError('')
    setKeyboardOpen(false)

    document.body.classList.remove('chat-keyboard-open')

    if (router.query.user) {
      router.replace('/chats', undefined, { shallow: true })
    }
  }

  // SEND MESSAGE

  const handleSendMessage = async (event) => {
    event.preventDefault()

    const messageText = newMessage.trim()

    if (!messageText || !activeConversation || !user || sending) {
      return
    }

    setSending(true)
    setError('')

    try {
      const { data, error: insertError } = await supabase
        .from('messages')
        .insert({
          conversation_id: activeConversation.id,
          sender_id: user.id,
          content: messageText,
        })
        .select()
        .single()

      if (insertError) {
        setError('Ошибка отправки: ' + insertError.message)
        return
      }

      if (data) {
        setMessages((previous) => {
          if (previous.some((item) => item.id === data.id)) {
            return previous
          }

          return [...previous, data]
        })

        setLatestMessages((previous) => ({
          ...previous,
          [data.conversation_id]: data,
        }))
      }

      setNewMessage('')

      const refreshedAt = new Date().toISOString()

      setConversations((previous) =>
        previous
          .map((conversation) =>
            conversation.id === activeConversation.id
              ? { ...conversation, updated_at: refreshedAt }
              : conversation
          )
          .sort(
            (a, b) =>
              new Date(b.updated_at).getTime() -
              new Date(a.updated_at).getTime()
          )
      )

      setActiveConversation((previous) =>
        previous?.id === activeConversation.id
          ? { ...previous, updated_at: refreshedAt }
          : previous
      )

      scrollToBottom('smooth')
    } catch (unexpectedError) {
      setError(
        'Неожиданная ошибка: ' +
        (unexpectedError?.message || 'Попробуйте позже')
      )
    } finally {
      setSending(false)
    }
  }

  // MESSAGE INPUT KEYBOARD

  const handleMessageKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()

      if (!sending && newMessage.trim()) {
        event.currentTarget.form?.requestSubmit()
      }
    }
  }

  // HELPERS

  const getOtherUserId = (conversation) =>
    conversation.participant_one === user?.id
      ? conversation.participant_two
      : conversation.participant_one

  const formatConversationTime = (timestamp) => {
    if (!timestamp) return ''

    const date = new Date(timestamp)
    const now = new Date()

    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    }

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)

    if (date.toDateString() === yesterday.toDateString()) {
      return 'Вчера'
    }

    return date.toLocaleDateString([], {
      day: '2-digit',
      month: '2-digit',
    })
  }

  const formatLastSeen = (timestamp) => {
    if (!timestamp) return 'давно не был(а) в сети'

    const date = new Date(timestamp)

    if (Number.isNaN(date.getTime())) {
      return 'давно не был(а) в сети'
    }

    const now = new Date(currentTime)
    const difference = now.getTime() - date.getTime()

    if (difference >= 0 && difference < 2 * 60 * 1000) {
      return 'В сети'
    }

    const time = date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })

    if (date.toDateString() === now.toDateString()) {
      return `был(а) в сети в ${time}`
    }

    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)

    if (date.toDateString() === yesterday.toDateString()) {
      return `был(а) в сети вчера в ${time}`
    }

    const dateText = date.toLocaleDateString([], {
      day: '2-digit',
      month: '2-digit',
      year: date.getFullYear() !== now.getFullYear()
        ? 'numeric'
        : undefined,
    })

    return `был(а) в сети ${dateText} в ${time}`
  }

  const activeProfile = activeOtherId
    ? profiles[activeOtherId]
    : null

  // LOADING

  if (loading) {
    return (
      <div className="chat-loading">
        <div className="loading-spinner" />
        <span>Загрузка чатов...</span>
      </div>
    )
  }

  // MAIN RENDER

  return (
    <div
      className={`chat-layout ${
        activeConversation ? 'chat-is-open' : 'chat-list-open'
      } ${keyboardOpen ? 'keyboard-open' : ''}`}
      style={
        keyboardOpen
          ? {
              '--chat-visual-height': `${viewportData.height}px`,
              '--chat-visual-offset-top': `${viewportData.offsetTop}px`,
            }
          : undefined
      }
    >
      <aside className="conversation-list">
        <div className="list-heading">
          <div>
            <span className="section-eyebrow">NEOVOID MESSAGES</span>
            <h2>Сообщения</h2>
          </div>

          <span className="chat-count" title="Непрочитанные сообщения">
            {unreadTotal}
          </span>
        </div>

        <div className="conversation-items">
          {conversations.length === 0 ? (
            <div className="empty-list">
              <div className="empty-icon">✉</div>
              <p>Пока нет диалогов</p>
              <span>Начните общение с автором или подписчиком</span>
            </div>
          ) : (
            conversations.map((conversation) => {
              const otherId = getOtherUserId(conversation)
              const profile = profiles[otherId]
              const isActive = activeConversation?.id === conversation.id
              const unreadCount = unreadByConversation[conversation.id] || 0
              const latestMessage = latestMessages[conversation.id]

              return (
                <button
                  type="button"
                  key={conversation.id}
                  className={`conversation-item ${isActive ? 'selected' : ''}`}
                  onClick={() => openConversation(conversation)}
                >
                  <div className="user-avatar">
                    {(profile?.display_name || profile?.username || '?')
                      .charAt(0)
                      .toUpperCase()}
                    <span className="avatar-glow" />
                  </div>

                  <div className="conversation-info">
                    <p className="conversation-name">
                      {profile?.display_name || profile?.username || 'Пользователь'}
                    </p>

                    <p className="conversation-username">
                      {latestMessage?.content || 'Начните общение'}
                    </p>
                  </div>

                  <div className="conversation-meta">
                    <span className="conversation-time">
                      {formatConversationTime(latestMessage?.created_at)}
                    </span>

                    {unreadCount > 0 && (
                      <span className="conversation-unread">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </div>
                </button>
              )
            })
          )}
        </div>
      </aside>

      <main className="chat-window">
        {activeConversation ? (
          <>
            <header className="chat-header">
              <button
                type="button"
                className="back-button"
                onClick={backToChats}
                aria-label="Назад к чатам"
              >
                <span>‹</span>
              </button>

              <div className="header-profile-link">
                <Link
                  href={
                    activeProfile?.username
                      ? `/user/${encodeURIComponent(activeProfile.username)}`
                      : '/chats'
                  }
                  className="header-avatar-link"
                >
                  <div className="user-avatar header-avatar">
                    {activeProfile?.display_name?.charAt(0).toUpperCase() ||
                      activeProfile?.username?.charAt(0).toUpperCase() ||
                      '?'}
                  </div>
                </Link>

                <Link
                  href={
                    activeProfile?.username
                      ? `/user/${encodeURIComponent(activeProfile.username)}`
                      : '/chats'
                  }
                  className="header-user-info"
                >
                  <span className="header-display-name">
                    {activeProfile?.display_name ||
                      activeProfile?.username ||
                      'Пользователь'}
                  </span>

                  <small
                    className={`header-last-seen ${
                      activeProfile?.last_seen &&
                      currentTime - new Date(activeProfile.last_seen).getTime() >= 0 &&
                      currentTime - new Date(activeProfile.last_seen).getTime() < 2 * 60 * 1000
                        ? 'is-online'
                        : ''
                    }`}
                  >
                    {formatLastSeen(activeProfile?.last_seen)}
                  </small>
                </Link>
              </div>
            </header>

            <div
              className="messages-container"
              ref={messagesContainerRef}
            >
              <div className="messages-list">
                {messages.length === 0 && (
                  <div className="empty-messages">
                    <div className="empty-messages-icon">✦</div>
                    <p>Начало вашего диалога</p>
                    <span>Напишите первое сообщение</span>
                  </div>
                )}

                {messages.map((message) => {
                  const isMine = message.sender_id === user.id

                  return (
                    <div
                      key={message.id}
                      className={`message-row ${
                        isMine ? 'my-message' : 'their-message'
                      }`}
                    >
                      <div className="message-bubble">
                        {message.content}
                      </div>

                      <span className="message-time">
                        {new Date(message.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {error && <div className="chat-error">{error}</div>}

            <form className="message-form" onSubmit={handleSendMessage}>
              <textarea
                ref={messageInputRef}
                rows={1}
                value={newMessage}
                onChange={(event) => setNewMessage(event.target.value)}
                onKeyDown={handleMessageKeyDown}
                placeholder="Напишите сообщение..."
                className="message-input"
                autoComplete="off"
                enterKeyHint="send"
              />

              <button
                type="submit"
                disabled={sending || !newMessage.trim()}
                className="pandora-button send-button"
              >
                {sending ? '...' : 'Отправить'}
              </button>
            </form>
          </>
        ) : (
          <div className="empty-chat">
            <div className="empty-chat-content">
              <div className="empty-chat-icon">✦</div>
              <h3>Ваше пространство общения</h3>
              <p>Выберите диалог слева, чтобы продолжить переписку</p>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
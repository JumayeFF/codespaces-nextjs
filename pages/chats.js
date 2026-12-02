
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

  // Изменение ширины списка чатов на ПК
  const [sidebarWidth, setSidebarWidth] = useState(320)
  const [isResizing, setIsResizing] = useState(false)

  const router = useRouter()
  const messagesContainerRef = useRef(null)
  const messageInputRef = useRef(null)

  const activeConversationRef = useRef(null)
  const conversationsRef = useRef([])

  const sidebarWidthRef = useRef(320)
  const resizeStartXRef = useRef(0)
  const resizeStartWidthRef = useRef(320)

  activeConversationRef.current = activeConversation
  conversationsRef.current = conversations

  const targetUserId = router.query.user

  const unreadTotal = Object.values(unreadByConversation).reduce(
    (total, count) => total + count,
    0
  )

  // =========================================
  // RESIZABLE SIDEBAR
  // =========================================

  const startResize = (event) => {
    if (window.innerWidth <= 1100) return

    event.preventDefault()

    resizeStartXRef.current = event.clientX
    resizeStartWidthRef.current = sidebarWidthRef.current

    setIsResizing(true)
  }

  useEffect(() => {
    if (!isResizing) return

    const handleMouseMove = (event) => {
      const difference = event.clientX - resizeStartXRef.current

      const nextWidth = Math.min(
        420,
        Math.max(72, resizeStartWidthRef.current + difference)
      )

      sidebarWidthRef.current = nextWidth
      setSidebarWidth(nextWidth)
    }

    const handleMouseUp = () => {
      setIsResizing(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)

      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [isResizing])

  // =========================================
  // UNREAD COUNTER
  // =========================================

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

  // =========================================
  // SCROLL TO BOTTOM
  // =========================================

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

  // =========================================
  // AUTO FOCUS DESKTOP
  // =========================================

  useEffect(() => {
    if (!activeConversation) return

    const isMobile = window.matchMedia('(max-width: 700px)').matches

    if (isMobile) return

    const frame = requestAnimationFrame(() => {
      messageInputRef.current?.focus({ preventScroll: true })
    })

    return () => cancelAnimationFrame(frame)
  }, [activeConversation?.id])

  // =========================================
  // AUTO RESIZE MESSAGE INPUT
  // =========================================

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

  // =========================================
  // MOBILE KEYBOARD / VISUAL VIEWPORT
  // =========================================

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

      // При изменении высоты экрана сохраняем последние сообщения видимыми
      if (keyboardVisible) {
        scrollToBottom('auto')
      }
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
  }, [activeConversation, scrollToBottom])

  // =========================================
  // REFRESH UNREAD MESSAGES
  // =========================================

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

  // =========================================
  // LOAD LATEST MESSAGES
  // =========================================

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

  // =========================================
  // REFRESH CONVERSATIONS
  // =========================================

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

  // =========================================
  // MARK CONVERSATION AS READ
  // =========================================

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

  // =========================================
  // INITIAL LOAD
  // =========================================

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

  // =========================================
  // REFRESH ACTIVE PROFILE LAST SEEN
  // =========================================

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

    const interval = setInterval(() => {
      refreshActiveProfile()
    }, 30000)

    return () => {
      isActive = false
      clearInterval(interval)
    }
  }, [activeOtherId])

  // =========================================
  // UPDATE DISPLAY CLOCK
  // =========================================

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now())
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  // =========================================
  // SUPABASE REALTIME
  // =========================================

  useEffect(() => {
    if (!user?.id) return

    const currentUser = user

    console.log('Realtime: подключаем канал для', currentUser.id)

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
          console.log(
            'Realtime message event:',
            payload.eventType,
            payload
          )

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
        console.log('Realtime status:', status)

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
      console.log('Realtime: отключаем канал')
      supabase.removeChannel(channel)
    }
  }, [
    user?.id,
    refreshUnread,
    refreshConversations,
    markConversationRead,
    scrollToBottom,
  ])

  // =========================================
  // FETCH MESSAGES
  // =========================================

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

  // =========================================
  // OPEN CONVERSATION
  // =========================================

  const openConversation = async (conversation) => {
    setError('')
    setMessages([])
    setNewMessage('')
    setActiveConversation(conversation)

    if (user) {
      await markConversationRead(conversation.id, user)
    }
  }

  // =========================================
  // BACK TO CONVERSATIONS
  // =========================================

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

  // =========================================
  // SEND MESSAGE
  // =========================================

  const handleSendMessage = async (event) => {
    event.preventDefault()

    const inputWasFocused =
      document.activeElement === messageInputRef.current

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

      // На телефоне оставляем клавиатуру открытой после отправки
      if (inputWasFocused) {
        requestAnimationFrame(() => {
          messageInputRef.current?.focus({ preventScroll: true })
          scrollToBottom('auto')
        })
      }
    } catch (unexpectedError) {
      setError(
        'Неожиданная ошибка: ' +
        (unexpectedError?.message || 'Попробуйте позже')
      )
    } finally {
      setSending(false)
    }
  }

  // =========================================
  // MESSAGE INPUT KEYBOARD
  // =========================================

  const handleMessageKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()

      if (!sending && newMessage.trim()) {
        event.currentTarget.form?.requestSubmit()
      }
    }
  }

  // =========================================
  // HELPERS
  // =========================================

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
    if (!timestamp) {
      return 'давно не был(а) в сети'
    }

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

  // =========================================
  // LOADING
  // =========================================

  if (loading) {
    return (
      <div className="chat-loading">
        <div className="loading-spinner" />
        <span>Загрузка чатов...</span>

        <style jsx>{`
          .chat-loading {
            min-height: 50vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 14px;
            color: var(--text-muted);
          }

          .loading-spinner {
            width: 28px;
            height: 28px;
            border: 2px solid rgba(130, 153, 237, 0.15);
            border-top-color: var(--neon-blue, #8299ed);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
          }

          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    )
  }

  // =========================================
  // MAIN RENDER
  // =========================================

  return (
    <div
      className={`chat-layout ${
        activeConversation ? 'chat-is-open' : 'chat-list-open'
      } ${keyboardOpen ? 'keyboard-open' : ''}`}
      style={{
        '--conversation-sidebar-width': `${sidebarWidth}px`,
        ...(keyboardOpen
          ? {
              '--chat-visual-height': `${viewportData.height}px`,
              '--chat-visual-offset-top': `${viewportData.offsetTop}px`,
            }
          : {}),
      }}
    >
      {/* CONVERSATION LIST */}
      <aside
        className={`conversation-list ${
          sidebarWidth <= 90 ? 'sidebar-collapsed' : ''
        }`}
      >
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
                  title={
                    sidebarWidth <= 90
                      ? profile?.display_name || profile?.username || 'Пользователь'
                      : undefined
                  }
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

      {/* RESIZER — DESKTOP ONLY */}
      <div
        className="sidebar-resizer"
        onMouseDown={startResize}
        title="Перетащите, чтобы изменить ширину списка чатов"
        role="separator"
        aria-orientation="vertical"
      >
        <div className="resizer-line" />
      </div>

      {/* CHAT WINDOW */}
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

      <style jsx>{`
        .chat-layout {
          --chat-blue: #8299ed;
          --chat-purple: #a18ad9;
          --chat-line: rgba(165, 175, 235, 0.12);

          position: relative;
          isolation: isolate;
          display: flex;
          width: 100%;
          height: calc(100dvh - 60px);
          min-height: 0;
          overflow: hidden;
          box-sizing: border-box;
          color: var(--text-main);
          background:
            radial-gradient(ellipse at 75% 5%, rgba(112,105,190,.11), transparent 40%),
            radial-gradient(ellipse at 15% 90%, rgba(82,116,200,.09), transparent 42%),
            var(--bg-deep);
        }

        .chat-layout *,
        .chat-layout *::before,
        .chat-layout *::after {
          box-sizing: border-box;
        }

        /* CONVERSATION LIST */

        .conversation-list {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          width: var(--conversation-sidebar-width, 320px);
          min-width: 72px;
          max-width: 420px;
          height: 100%;
          min-height: 0;
          flex: 0 0 auto;
          overflow: hidden;
          background: linear-gradient(145deg, rgba(255,255,255,.045), transparent 45%), rgba(14,16,29,.78);
          border-right: 1px solid var(--chat-line);
          backdrop-filter: blur(28px) saturate(145%);
          -webkit-backdrop-filter: blur(28px) saturate(145%);
        }

        .conversation-list::after {
          content: '';
          position: absolute;
          top: 0;
          right: 0;
          width: 1px;
          height: 100%;
          background: linear-gradient(to bottom, rgba(151,167,255,.18), transparent 45%, rgba(160,130,220,.12));
          pointer-events: none;
        }

        /* RESIZER */

        .sidebar-resizer {
          position: relative;
          z-index: 10;
          width: 7px;
          min-width: 7px;
          height: 100%;
          flex: 0 0 7px;
          display: flex;
          align-items: stretch;
          justify-content: center;
          cursor: col-resize;
          background: transparent;
          touch-action: none;
        }

        .resizer-line {
          width: 1px;
          height: 100%;
          background: rgba(165,175,235,.08);
          transition: width .15s ease, background .15s ease;
        }

        .sidebar-resizer:hover .resizer-line {
          width: 3px;
          background: rgba(130,153,237,.75);
          box-shadow: 0 0 10px rgba(130,153,237,.2);
        }

        .list-heading {
          min-height: 90px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 18px 22px;
          border-bottom: 1px solid var(--chat-line);
          background: rgba(255,255,255,.015);
        }

        .section-eyebrow {
          display: block;
          margin-bottom: 5px;
          color: var(--chat-purple);
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 2px;
        }

        .list-heading h2 {
          margin: 0;
          color: var(--text-main);
          font-size: 21px;
          font-weight: 700;
          letter-spacing: -.5px;
        }

        .chat-count {
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: 29px;
          height: 29px;
          padding: 0 8px;
          border: 1px solid rgba(130,153,237,.18);
          border-radius: 10px;
          color: var(--chat-blue);
          background: rgba(130,153,237,.09);
          font-size: 12px;
          font-weight: 700;
          flex-shrink: 0;
        }

        .conversation-items {
          flex: 1 1 0%;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 10px;
          overscroll-behavior: contain;
          -webkit-overflow-scrolling: touch;
        }

        .conversation-item {
          position: relative;
          width: 100%;
          min-height: 76px;
          display: flex;
          align-items: center;
          gap: 13px;
          padding: 12px;
          margin-bottom: 5px;
          overflow: hidden;
          color: var(--text-main);
          text-align: left;
          border: 1px solid transparent;
          border-radius: 17px;
          background: transparent;
          cursor: pointer;
          transition: background .2s ease, border-color .2s ease, transform .2s ease;
        }

        .conversation-item:hover {
          background: rgba(255,255,255,.045);
          border-color: rgba(255,255,255,.055);
        }

        .conversation-item:active {
          transform: scale(.99);
        }

        .conversation-item.selected {
          border-color: rgba(130,153,237,.19);
          background: linear-gradient(110deg, rgba(130,153,237,.14), rgba(161,138,217,.09));
          box-shadow: inset 0 1px 0 rgba(255,255,255,.045);
        }

        .user-avatar {
          position: relative;
          width: 45px;
          height: 45px;
          min-width: 45px;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,.2);
          border-radius: 15px;
          color: #fff;
          background: linear-gradient(135deg, #8299ed, #9a83cf 55%, #6e75b9);
          font-size: 18px;
          font-weight: 800;
          box-shadow: 0 5px 18px rgba(104,119,205,.18), inset 0 1px 0 rgba(255,255,255,.28);
        }

        .avatar-glow {
          position: absolute;
          top: -20px;
          left: -10px;
          width: 45px;
          height: 25px;
          transform: rotate(-35deg);
          background: rgba(255,255,255,.18);
          filter: blur(10px);
        }

        .conversation-info {
          flex: 1;
          min-width: 0;
          overflow: hidden;
        }

        .conversation-name,
        .conversation-username {
          margin: 0;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .conversation-name {
          margin-bottom: 5px;
          color: var(--text-main);
          font-size: 13px;
          font-weight: 700;
        }

        .conversation-username {
          color: var(--text-muted);
          font-size: 11px;
        }

        .conversation-meta {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          justify-content: space-between;
          align-self: stretch;
          flex-shrink: 0;
          min-width: 35px;
          padding: 2px 0;
          gap: 7px;
        }

        .conversation-time {
          color: var(--text-muted);
          font-size: 10px;
          white-space: nowrap;
          opacity: .8;
        }

        .conversation-unread {
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: 21px;
          height: 21px;
          padding: 0 6px;
          border-radius: 20px;
          color: #fff;
          background: linear-gradient(135deg, #8299ed, #a18ad9);
          box-shadow: 0 3px 12px rgba(130,153,237,.25);
          font-size: 10px;
          font-weight: 800;
        }

        .empty-list {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 230px;
          padding: 25px;
          text-align: center;
        }

        .empty-icon {
          width: 52px;
          height: 52px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 14px;
          border: 1px solid var(--chat-line);
          border-radius: 17px;
          color: var(--chat-blue);
          background: rgba(130,153,237,.08);
          font-size: 23px;
        }

        .empty-list p {
          margin: 0 0 7px;
          color: var(--text-main);
          font-size: 14px;
          font-weight: 700;
        }

        .empty-list span {
          max-width: 210px;
          color: var(--text-muted);
          font-size: 11px;
          line-height: 1.6;
        }

        /* COLLAPSED SIDEBAR */

        .conversation-list.sidebar-collapsed .list-heading {
          justify-content: center;
          padding: 12px 5px;
        }

        .conversation-list.sidebar-collapsed .list-heading > div {
          display: none;
        }

        .conversation-list.sidebar-collapsed .chat-count {
          min-width: 28px;
          padding: 0 5px;
        }

        .conversation-list.sidebar-collapsed .conversation-items {
          padding: 10px 5px;
        }

        .conversation-list.sidebar-collapsed .conversation-item {
          justify-content: center;
          gap: 0;
          padding: 8px 3px;
          min-height: 62px;
          border-radius: 14px;
        }

        .conversation-list.sidebar-collapsed .conversation-info,
        .conversation-list.sidebar-collapsed .conversation-meta {
          display: none;
        }

        .conversation-list.sidebar-collapsed .user-avatar {
          width: 43px;
          height: 43px;
          min-width: 43px;
          border-radius: 14px;
        }

        .conversation-list.sidebar-collapsed .empty-list {
          padding: 8px 3px;
        }

        .conversation-list.sidebar-collapsed .empty-list p,
        .conversation-list.sidebar-collapsed .empty-list span {
          display: none;
        }

        .conversation-list.sidebar-collapsed .empty-icon {
          width: 42px;
          height: 42px;
          margin-bottom: 0;
        }

        /* CHAT WINDOW */

        .chat-window {
          position: relative;
          isolation: isolate;
          flex: 1 1 0%;
          min-width: 0;
          min-height: 0;
          height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          background: radial-gradient(ellipse at 80% 0%, rgba(119,111,190,.09), transparent 45%), rgba(9,11,21,.46);
        }

        .chat-window::before,
        .chat-window::after {
          content: '';
          position: absolute;
          z-index: -1;
          width: 400px;
          height: 400px;
          border-radius: 50%;
          filter: blur(90px);
          pointer-events: none;
        }

        .chat-window::before {
          top: -180px;
          right: -100px;
          background: rgba(125,117,210,.055);
        }

        .chat-window::after {
          bottom: -180px;
          left: 10%;
          background: rgba(94,135,205,.045);
        }

        /* CHAT HEADER */

        .chat-header {
          position: relative;
          z-index: 3;
          min-height: 76px;
          flex: 0 0 76px;
          display: flex;
          align-items: center;
          gap: 13px;
          padding: 10px 24px;
          border-bottom: 1px solid var(--chat-line);
          background: linear-gradient(110deg, rgba(255,255,255,.045), rgba(255,255,255,.012)), rgba(15,17,31,.78);
          backdrop-filter: blur(28px) saturate(150%);
          -webkit-backdrop-filter: blur(28px) saturate(150%);
          box-shadow: 0 5px 25px rgba(0,0,0,.08);
        }

        .chat-header::before {
          content: '';
          position: absolute;
          top: 0;
          left: 5%;
          right: 5%;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.13), transparent);
        }

        .header-profile-link {
          display: flex !important;
          flex-direction: row !important;
          flex-wrap: nowrap !important;
          align-items: center !important;
          justify-content: flex-start !important;
          gap: 12px !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: auto !important;
          height: auto !important;
          padding: 0 !important;
          margin: 0 !important;
          text-decoration: none !important;
          color: inherit;
        }

        .header-avatar-link {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: center !important;
          flex: 0 0 43px !important;
          width: 43px !important;
          min-width: 43px !important;
          height: 43px !important;
          padding: 0 !important;
          margin: 0 !important;
          text-decoration: none !important;
          border: none !important;
          background: transparent !important;
        }

        .header-avatar {
          display: flex !important;
          flex: 0 0 43px !important;
          width: 43px !important;
          height: 43px !important;
          min-width: 43px !important;
          margin: 0 !important;
          border-radius: 14px;
        }

        .header-user-info {
          display: flex !important;
          flex-direction: column !important;
          flex-wrap: nowrap !important;
          flex: 1 1 auto !important;
          align-items: flex-start !important;
          justify-content: center !important;
          gap: 4px !important;
          width: auto !important;
          min-width: 0 !important;
          height: auto !important;
          padding: 0 !important;
          margin: 0 !important;
          overflow: hidden;
          text-decoration: none !important;
          border: none !important;
          background: transparent !important;
        }

        .header-display-name {
          display: block !important;
          width: 100%;
          margin: 0 !important;
          overflow: hidden;
          color: var(--text-main);
          font-size: 14px;
          font-weight: 700;
          line-height: 1.3;
          text-decoration: none !important;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .header-last-seen {
          display: block !important;
          width: 100%;
          margin: 0 !important;
          overflow: hidden;
          color: var(--text-muted);
          font-size: 10px;
          font-weight: 500;
          line-height: 1.3;
          text-decoration: none !important;
          text-overflow: ellipsis;
          white-space: nowrap;
          opacity: .85;
        }

        .header-last-seen.is-online {
          color: #83d6ae;
          opacity: 1;
        }

        .header-profile-link:hover .header-display-name {
          color: #b4c3ff;
        }

        .header-profile-link a,
        .header-profile-link a:hover,
        .header-profile-link a:focus,
        .header-profile-link a:active,
        .header-profile-link a:visited,
        .header-profile-link a *,
        .header-profile-link a:hover *,
        .header-profile-link a:focus * {
          text-decoration: none !important;
        }

        .back-button {
          display: none;
          width: 35px;
          height: 40px;
          flex-shrink: 0;
          align-items: center;
          justify-content: center;
          padding: 0;
          border: 0;
          border-radius: 12px;
          color: var(--chat-blue);
          background: rgba(130,153,237,.08);
          font-size: 32px;
          line-height: 1;
          cursor: pointer;
        }

        /* MESSAGES */

        .messages-container {
          position: relative;
          z-index: 1;
          flex: 1 1 0%;
          min-width: 0;
          min-height: 0;
          width: 100%;
          height: 0;
          display: block;
          overflow-x: hidden;
          overflow-y: auto;
          padding: 24px clamp(16px, 4vw, 48px);
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
          scrollbar-gutter: stable;
          scrollbar-width: thin;
          scrollbar-color: rgba(150,165,225,.35) transparent;
        }

        .messages-list {
          width: 100%;
          min-height: 100%;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          gap: 13px;
          margin: 0;
        }

        .message-row {
          display: flex;
          flex-direction: column;
          max-width: min(72%, 620px);
          flex: 0 0 auto;
          animation: messageAppear .2s ease both;
        }

        @keyframes messageAppear {
          from {
            opacity: 0;
            transform: translateY(5px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .my-message {
          align-self: flex-end;
          align-items: flex-end;
        }

        .their-message {
          align-self: flex-start;
          align-items: flex-start;
        }

        .message-bubble {
          position: relative;
          max-width: 100%;
          overflow: hidden;
          padding: 12px 16px;
          border: 1px solid rgba(190,200,255,.12);
          border-radius: 17px;
          color: var(--text-main);
          background: linear-gradient(135deg, rgba(255,255,255,.065), rgba(255,255,255,.018)), rgba(27,30,48,.68);
          box-shadow: 0 5px 18px rgba(0,0,0,.08), inset 0 1px 0 rgba(255,255,255,.045);
          font-size: 13px;
          line-height: 1.55;
          overflow-wrap: anywhere;
          white-space: pre-wrap;
        }

        .message-bubble::before {
          content: '';
          position: absolute;
          top: 0;
          left: 12%;
          width: 65%;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.12), transparent);
        }

        .my-message .message-bubble {
          color: #fff;
          border: 1px solid rgba(190,190,255,.2);
          border-bottom-right-radius: 5px;
          background: linear-gradient(125deg, rgba(130,153,237,.94), rgba(142,128,206,.94));
          box-shadow: 0 7px 22px rgba(105,116,205,.16), inset 0 1px 0 rgba(255,255,255,.2);
        }

        .their-message .message-bubble {
          border-bottom-left-radius: 5px;
        }

        .message-time {
          margin: 5px 4px 0;
          color: var(--text-muted);
          font-size: 9px;
          opacity: .75;
        }

        .empty-messages {
          flex: 1 0 auto;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 220px;
          text-align: center;
        }

        .empty-messages-icon {
          width: 55px;
          height: 55px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 15px;
          border: 1px solid rgba(130,153,237,.17);
          border-radius: 18px;
          color: var(--chat-blue);
          background: rgba(130,153,237,.08);
          box-shadow: 0 0 30px rgba(130,153,237,.07);
          font-size: 25px;
        }

        .empty-messages p {
          margin: 0 0 6px;
          color: var(--text-main);
          font-size: 14px;
          font-weight: 700;
        }

        .empty-messages span {
          color: var(--text-muted);
          font-size: 11px;
        }

        /* MESSAGE INPUT */

        .message-form {
          position: relative;
          z-index: 4;
          flex: 0 0 auto;
          width: 100%;
          min-width: 0;
          display: flex;
          align-items: flex-end;
          gap: 11px;
          padding: 14px 24px;
          padding-bottom: max(14px, env(safe-area-inset-bottom));
          border-top: 1px solid var(--chat-line);
          background: linear-gradient(110deg, rgba(255,255,255,.035), rgba(255,255,255,.008)), rgba(14,16,29,.91);
          backdrop-filter: blur(28px) saturate(150%);
          -webkit-backdrop-filter: blur(28px) saturate(150%);
          box-shadow: 0 -8px 30px rgba(0,0,0,.09);
        }

        .message-form::before {
          content: '';
          position: absolute;
          top: 0;
          left: 15%;
          right: 15%;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.1), transparent);
        }

        .message-input {
          flex: 1 1 auto;
          width: 0;
          min-width: 0;
          min-height: 46px;
          max-height: 140px;
          height: 46px;
          margin: 0;
          padding: 12px 17px;
          border: 1px solid rgba(160,175,235,.14);
          border-radius: 15px;
          outline: none;
          resize: none;
          overflow-x: hidden;
          overflow-y: hidden;
          color: var(--text-main);
          background: rgba(255,255,255,.045);
          font-family: inherit;
          font-size: 13px;
          line-height: 1.5;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          word-break: break-word;
          box-shadow: inset 0 1px 3px rgba(0,0,0,.12);
          transition: border-color .2s ease, background .2s ease, box-shadow .2s ease;
          touch-action: manipulation;
          -webkit-appearance: none;
          appearance: none;
        }

        .message-input::placeholder {
          color: var(--text-muted);
          opacity: .8;
        }

        .message-input:focus {
          border-color: rgba(130,153,237,.48);
          background: rgba(255,255,255,.065);
          box-shadow: 0 0 0 3px rgba(130,153,237,.08), inset 0 1px 3px rgba(0,0,0,.1);
        }

        .send-button {
          width: auto;
          min-width: 112px;
          min-height: 46px;
          flex: 0 0 auto;
          margin: 0;
          padding: 0 19px;
          border: 1px solid rgba(190,195,255,.2);
          border-radius: 14px;
          color: #fff;
          background: linear-gradient(120deg, #8299ed, #9b88d4);
          font-family: inherit;
          font-size: 12px;
          font-weight: 700;
          box-shadow: 0 5px 18px rgba(112,125,205,.17), inset 0 1px 0 rgba(255,255,255,.22);
          cursor: pointer;
          transition: transform .2s ease, filter .2s ease, opacity .2s ease;
        }

        .send-button:hover:not(:disabled) {
          filter: brightness(1.1);
          transform: translateY(-1px);
        }

        .send-button:active:not(:disabled) {
          transform: scale(.97);
        }

        .send-button:disabled {
          opacity: .45;
          cursor: not-allowed;
          box-shadow: none;
        }

        .chat-error {
          position: relative;
          z-index: 3;
          flex: 0 0 auto;
          margin: 8px 20px;
          padding: 10px 13px;
          border: 1px solid rgba(255,100,120,.2);
          border-radius: 12px;
          color: #ff9aa9;
          background: rgba(255,77,100,.08);
          font-size: 11px;
          overflow-wrap: anywhere;
        }

        /* EMPTY CHAT */

        .empty-chat {
          flex: 1 1 0%;
          min-height: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 25px;
          text-align: center;
        }

        .empty-chat-content {
          max-width: 340px;
        }

        .empty-chat-icon {
          width: 68px;
          height: 68px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 20px;
          border: 1px solid rgba(130,153,237,.16);
          border-radius: 22px;
          color: var(--chat-blue);
          background: linear-gradient(135deg, rgba(130,153,237,.12), rgba(161,138,217,.08));
          box-shadow: 0 10px 35px rgba(0,0,0,.12), inset 0 1px 0 rgba(255,255,255,.08);
          font-size: 29px;
        }

        .empty-chat h3 {
          margin: 0 0 9px;
          color: var(--text-main);
          font-size: 18px;
          font-weight: 700;
        }

        .empty-chat p {
          margin: 0;
          color: var(--text-muted);
          font-size: 12px;
          line-height: 1.7;
        }

        /* SCROLLBARS */

        .conversation-items::-webkit-scrollbar,
        .messages-container::-webkit-scrollbar {
          width: 6px;
        }

        .conversation-items::-webkit-scrollbar-track,
        .messages-container::-webkit-scrollbar-track {
          background: transparent;
        }

        .conversation-items::-webkit-scrollbar-thumb,
        .messages-container::-webkit-scrollbar-thumb {
          border-radius: 20px;
          background: rgba(150,165,225,.35);
          border: 1px solid transparent;
          background-clip: padding-box;
        }

        .conversation-items::-webkit-scrollbar-thumb:hover,
        .messages-container::-webkit-scrollbar-thumb:hover {
          background: rgba(150,165,225,.65);
          background-clip: padding-box;
        }

        .conversation-items,
        .messages-container {
          scrollbar-width: thin;
          scrollbar-color: rgba(150,165,225,.35) transparent;
        }

        /* TABLET */

        @media (min-width: 701px) and (max-width: 1100px) {
          .conversation-list {
            width: 280px;
            min-width: 250px;
            max-width: 280px;
          }

          .sidebar-resizer {
            display: none;
          }

          .messages-container {
            padding-right: 24px;
            padding-left: 24px;
          }

          .message-form {
            padding-right: 18px;
            padding-left: 18px;
          }
        }

        /* MOBILE */

        @media (max-width: 700px) {
          .chat-layout {
            width: 100%;
            height: calc(100dvh - 124px - env(safe-area-inset-bottom, 0px));
            min-height: 0;
            position: relative;
            overflow: hidden;
          }

          .conversation-list {
            display: none;
            width: 100%;
            min-width: 0;
            max-width: none;
            height: 100%;
            min-height: 0;
            border-right: 0;
          }

          .sidebar-resizer {
            display: none !important;
          }

          .chat-layout.chat-list-open .conversation-list {
            display: flex;
          }

          .chat-layout.chat-list-open .chat-window {
            display: none;
          }

          .chat-layout.chat-is-open .conversation-list {
            display: none !important;
          }

          .chat-layout.chat-is-open .chat-window {
            display: flex;
            width: 100%;
            min-width: 0;
            height: 100%;
          }

          .list-heading {
            min-height: 76px;
            padding: 13px 17px;
          }

          .list-heading h2 {
            font-size: 19px;
          }

          .conversation-items {
            padding: 9px;
          }

          .conversation-item {
            min-height: 72px;
            padding: 11px;
          }

          .chat-header {
            min-height: 65px;
            flex: 0 0 65px;
            gap: 10px;
            padding: 8px 13px;
          }

          .back-button {
            display: flex;
          }

          .header-avatar-link {
            flex-basis: 39px !important;
            width: 39px !important;
            min-width: 39px !important;
            height: 39px !important;
          }

          .header-avatar {
            width: 39px !important;
            height: 39px !important;
            min-width: 39px !important;
            flex-basis: 39px !important;
            border-radius: 13px;
          }

          .header-display-name {
            font-size: 13px;
          }

          .header-last-seen {
            font-size: 9px;
          }

          .messages-container {
            flex: 1 1 0%;
            min-height: 0;
            height: 0;
            padding: 14px 12px;
            scrollbar-gutter: auto;
          }

          .messages-list {
            gap: 11px;
          }

          .message-row {
            max-width: 85%;
          }

          .message-bubble {
            padding: 10px 13px;
            border-radius: 15px;
            font-size: 13px;
          }

          .message-form {
            flex: 0 0 auto;
            gap: 7px;
            padding: 9px 10px;
            padding-bottom: max(9px, env(safe-area-inset-bottom, 0px));
          }

          .message-input {
            min-height: 43px;
            max-height: 110px;
            height: 43px;
            padding: 10px 12px;
            border-radius: 13px;
            font-size: 13px;
          }

          .send-button {
            min-width: 88px;
            min-height: 43px;
            padding: 0 11px;
            border-radius: 12px;
            font-size: 11px;
          }

          .chat-error {
            margin: 6px 10px;
          }

          .empty-chat h3 {
            font-size: 16px;
          }

          /* CHAT WHEN MOBILE KEYBOARD IS OPEN */

          .chat-layout.keyboard-open {
            position: fixed;
            top: calc(var(--chat-visual-offset-top, 0px) + 60px);
            left: 0;
            right: 0;
            width: 100%;
            height: calc(var(--chat-visual-height, 100dvh) - 60px);
            min-height: 0;
            max-height: none;
            z-index: 20;
            overflow: hidden;
          }

          .chat-layout.keyboard-open .chat-window {
            height: 100%;
            min-height: 0;
            overflow: hidden;
          }

          .chat-layout.keyboard-open .messages-container {
            flex: 1 1 0%;
            min-height: 0;
            height: 0;
            overflow-y: auto;
          }

          .chat-layout.keyboard-open .message-form {
            flex-shrink: 0;
          }
        }

        @media (max-width: 380px) {
          .message-form {
            gap: 6px;
            padding-right: 8px;
            padding-left: 8px;
          }

          .send-button {
            min-width: 76px;
            padding: 0 8px;
            font-size: 10px;
          }

          .message-row {
            max-width: 90%;
          }
        }

        /* REDUCED MOTION */

        @media (prefers-reduced-motion: reduce) {
          .message-row {
            animation: none;
          }

          .conversation-item,
          .send-button {
            transition: none;
          }
        }
      `}</style>
    </div>
  )
}

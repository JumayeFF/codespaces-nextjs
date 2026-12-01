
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

  const router = useRouter()
  const messagesContainerRef = useRef(null)
  const targetUserId = router.query.user

  const scrollToBottom = useCallback((behavior = 'auto') => {
    requestAnimationFrame(() => {
      const container = messagesContainerRef.current

      if (container) {
        container.scrollTo({
          top: container.scrollHeight,
          behavior,
        })
      }
    })
  }, [])

  // Загрузка пользователя, чатов и профилей
  useEffect(() => {
    if (!router.isReady) return

    let isActive = true

    const initChats = async () => {
      setLoading(true)
      setError('')
      setActiveConversation(null)
      setMessages([])

      try {
        const { data: userData, error: userError } =
          await supabase.auth.getUser()

        if (!isActive) return

        if (userError || !userData?.user) {
          setError('Не удалось определить пользователя')
          router.replace('/login')
          return
        }

        const currentUser = userData.user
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
            'Не удалось загрузить чаты: ' +
            conversationsError.message
          )
          return
        }

        const loadedConversations = conversationsData || []
        setConversations(loadedConversations)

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
              .select('id, display_name, username')
              .in('id', uniqueParticipantIds)

          if (!isActive) return

          if (profilesError) {
            setError(
              'Не удалось загрузить профили: ' +
              profilesError.message
            )
          } else {
            ;(profilesData || []).forEach((profile) => {
              profilesMap[profile.id] = profile
            })
          }
        }

        // Если пользователь пришёл со страницы профиля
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
                'Не удалось создать чат: ' +
                conversationError.message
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

            setConversations((previous) => {
              if (previous.some((item) => item.id === conversation.id)) {
                return previous
              }

              return [conversation, ...previous]
            })
          }

          if (!profilesMap[requestedUserId]) {
            const { data: targetProfile } = await supabase
              .from('profiles')
              .select('id, display_name, username')
              .eq('id', requestedUserId)
              .maybeSingle()

            if (!isActive) return

            if (targetProfile) {
              profilesMap[requestedUserId] = targetProfile
            }
          }

          setProfiles(profilesMap)
          setActiveConversation(conversation)
        } else {
          setProfiles(profilesMap)
          // Не открываем первый чат автоматически.
          // Сначала пользователь видит список диалогов.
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
  }, [router.isReady, targetUserId])

  // Загрузка сообщений и подключение Realtime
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
          'Не удалось загрузить сообщения: ' +
          messagesError.message
        )
        return
      }

      setMessages(data || [])

      requestAnimationFrame(() => {
        scrollToBottom('auto')
      })
    }

    fetchMessages()

    const channel = supabase
      .channel(`chat_${activeConversation.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeConversation.id}`,
        },
        (payload) => {
          setMessages((previous) => {
            if (previous.some((item) => item.id === payload.new.id)) {
              return previous
            }

            return [...previous, payload.new]
          })

          scrollToBottom('smooth')
        }
      )
      .subscribe()

    return () => {
      isActive = false
      supabase.removeChannel(channel)
    }
  }, [activeConversation, user, scrollToBottom])

  // Прокрутка вниз после изменения списка сообщений
  useEffect(() => {
    scrollToBottom('auto')
  }, [messages, scrollToBottom])

  // Открыть диалог
  const openConversation = (conversation) => {
    setError('')
    setMessages([])
    setNewMessage('')
    setActiveConversation(conversation)
  }

  // Вернуться к списку чатов
  const backToChats = () => {
    setActiveConversation(null)
    setMessages([])
    setNewMessage('')
    setError('')

    if (router.query.user) {
      router.replace('/chats', undefined, { shallow: true })
    }
  }

  // Отправить сообщение
  const handleSendMessage = async (event) => {
    event.preventDefault()

    const messageText = newMessage.trim()

    if (
      !messageText ||
      !activeConversation ||
      !user ||
      sending
    ) {
      return
    }

    setSending(true)
    setError('')

    try {
      const { error: insertError } = await supabase
        .from('messages')
        .insert({
          conversation_id: activeConversation.id,
          sender_id: user.id,
          content: messageText,
        })

      if (insertError) {
        setError('Ошибка отправки: ' + insertError.message)
        return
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
    } catch (unexpectedError) {
      setError(
        'Неожиданная ошибка: ' +
        (unexpectedError?.message || 'Попробуйте позже')
      )
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return (
      <div className="chat-loading">
        Загрузка чатов...

        <style jsx>{`
          .chat-loading {
            color: var(--neon-blue);
            text-align: center;
            margin-top: 20vh;
          }
        `}</style>
      </div>
    )
  }

  const getOtherUserId = (conversation) =>
    conversation.participant_one === user?.id
      ? conversation.participant_two
      : conversation.participant_one

  const activeOtherId = activeConversation
    ? getOtherUserId(activeConversation)
    : null

  const activeProfile = activeOtherId
    ? profiles[activeOtherId]
    : null

  return (
    <div
      className={`chat-layout ${
        activeConversation ? 'chat-is-open' : 'chat-list-open'
      }`}
    >
      {/* СПИСОК ДИАЛОГОВ */}
      <aside className="conversation-list">
        <div className="list-heading">
          <h2>Чаты</h2>
        </div>

        <div className="conversation-items">
          {conversations.length === 0 ? (
            <p className="empty-list">Нет чатов</p>
          ) : (
            conversations.map((conversation) => {
              const otherId = getOtherUserId(conversation)
              const profile = profiles[otherId]
              const isActive =
                activeConversation?.id === conversation.id

              return (
                <button
                  type="button"
                  key={conversation.id}
                  className={`conversation-item ${
                    isActive ? 'selected' : ''
                  }`}
                  onClick={() => openConversation(conversation)}
                >
                  <div className="user-avatar">
                    {profile?.display_name?.charAt(0).toUpperCase() || '?'}
                  </div>

                  <div className="conversation-info">
                    <p className="conversation-name">
                      {profile?.display_name || 'Пользователь'}
                    </p>

                    <p className="conversation-username">
                      {profile?.username
                        ? `@${profile.username}`
                        : ''}
                    </p>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </aside>

      {/* ОКНО ПЕРЕПИСКИ */}
      <main className="chat-window">
        {activeConversation ? (
          <>
            {/* ШАПКА ЧАТА */}
            <header className="chat-header">
              <button
                type="button"
                className="back-button"
                onClick={backToChats}
                aria-label="Назад к чатам"
              >
                ←
              </button>

              <div className="user-avatar header-avatar">
                {activeProfile?.display_name?.charAt(0).toUpperCase() || '?'}
              </div>

              <div className="header-user-info">
                <h3>
                  {activeProfile?.display_name || 'Пользователь'}
                </h3>

                {activeProfile?.username && (
                  <Link
                    href={`/user/${encodeURIComponent(
                      activeProfile.username
                    )}`}
                  >
                    Посмотреть профиль
                  </Link>
                )}
              </div>
            </header>

            {/* СООБЩЕНИЯ */}
            <div
              className="messages-container"
              ref={messagesContainerRef}
            >
              <div className="messages-list">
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
                        {new Date(message.created_at).toLocaleTimeString(
                          [],
                          {
                            hour: '2-digit',
                            minute: '2-digit',
                          }
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* ОШИБКА */}
            {error && (
              <div className="chat-error">
                {error}
              </div>
            )}

            {/* ПОЛЕ ВВОДА */}
            <form
              className="message-form"
              onSubmit={handleSendMessage}
            >
              <input
                type="text"
                value={newMessage}
                onChange={(event) => setNewMessage(event.target.value)}
                placeholder="Напишите сообщение..."
                className="pandora-input"
                autoComplete="off"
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
            {error || 'Выберите чат'}
          </div>
        )}
      </main>

      <style jsx>{`
        .chat-layout {
          height: calc(100dvh - 60px);
          min-height: 0;
          width: 100%;
          display: flex;
          overflow: hidden;
          background: var(--bg-deep);
        }

        .conversation-list {
          width: 300px;
          min-width: 260px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          border-right: 1px solid var(--border-glow);
          background: rgba(20, 15, 35, 0.5);
          min-height: 0;
        }

        .list-heading {
          padding: 20px;
          border-bottom: 1px solid var(--border-glow);
          text-align: center;
          flex-shrink: 0;
        }

        .list-heading h2 {
          margin: 0;
          font-size: 18px;
          color: var(--neon-blue);
        }

        .conversation-items {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
        }

        .empty-list {
          text-align: center;
          color: var(--text-muted);
          margin-top: 25px;
        }

        .conversation-item {
          width: 100%;
          padding: 15px 20px;
          display: flex;
          align-items: center;
          gap: 12px;
          text-align: left;
          border: 0;
          border-left: 3px solid transparent;
          background: transparent;
          cursor: pointer;
          color: var(--text-main);
        }

        .conversation-item:hover,
        .conversation-item.selected {
          background: rgba(138, 43, 226, 0.2);
        }

        .conversation-item.selected {
          border-left-color: var(--neon-purple);
        }

        .user-avatar {
          width: 42px;
          height: 42px;
          min-width: 42px;
          border-radius: 50%;
          background: linear-gradient(
            45deg,
            var(--neon-blue),
            var(--neon-purple)
          );
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-weight: bold;
        }

        .conversation-info {
          flex: 1;
          min-width: 0;
        }

        .conversation-name,
        .conversation-username {
          margin: 0;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .conversation-name {
          font-weight: 600;
          color: var(--text-main);
        }

        .conversation-username {
          font-size: 12px;
          color: var(--text-muted);
        }

        .chat-window {
          flex: 1;
          min-width: 0;
          min-height: 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .empty-chat {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-muted);
          text-align: center;
          padding: 20px;
        }

        .chat-header {
          min-height: 76px;
          flex-shrink: 0;
          padding: 12px 20px;
          border-bottom: 1px solid var(--border-glow);
          display: flex;
          align-items: center;
          gap: 12px;
          background: rgba(20, 15, 35, 0.5);
        }

        .back-button {
          display: none;
          border: 0;
          background: transparent;
          color: var(--neon-blue);
          font-size: 28px;
          cursor: pointer;
          padding: 4px 10px 4px 0;
        }

        .header-user-info {
          min-width: 0;
        }

        .header-user-info h3 {
          margin: 0;
          color: var(--text-main);
          font-size: 16px;
        }

        .header-user-info a {
          color: var(--neon-blue);
          font-size: 12px;
          text-decoration: none;
        }

        /* Область сообщений */
        .messages-container {
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 20px;
          overscroll-behavior: contain;
          -webkit-overflow-scrolling: touch;
        }

        /*
          margin-top: auto прижимает короткий список сообщений
          к низу. Когда сообщений становится много, список
          растёт вверх и появляется обычная прокрутка.
        */
        .messages-list {
          margin-top: auto;
          display: flex;
          flex-direction: column;
          gap: 10px;
          width: 100%;
        }

        .message-row {
          display: flex;
          flex-direction: column;
          max-width: min(75%, 600px);
          flex-shrink: 0;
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
          padding: 10px 15px;
          border-radius: 15px;
          overflow-wrap: anywhere;
          color: var(--text-main);
          background: var(--bg-card);
          border: 1px solid var(--border-glow);
        }

        .my-message .message-bubble {
          color: white;
          border: none;
          background: linear-gradient(
            90deg,
            var(--neon-purple),
            var(--neon-blue)
          );
          border-bottom-right-radius: 2px;
        }

        .their-message .message-bubble {
          border-bottom-left-radius: 2px;
        }

        .message-time {
          margin-top: 3px;
          font-size: 10px;
          color: var(--text-muted);
        }

        /* Поле ввода всегда остаётся внизу окна */
        .message-form {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 15px 20px;
          padding-bottom: max(15px, env(safe-area-inset-bottom));
          border-top: 1px solid var(--border-glow);
          background: rgba(20, 15, 35, 0.95);
          position: relative;
          z-index: 2;
        }

        .message-form input {
          flex: 1;
          min-width: 0;
          margin: 0;
        }

        .send-button {
          width: auto;
          flex-shrink: 0;
          padding: 0 24px;
          margin: 0;
        }

        .chat-error {
          flex-shrink: 0;
          margin: 8px 15px;
          padding: 10px;
          border-radius: 8px;
          color: #ff4d4d;
          background: rgba(255, 77, 77, 0.1);
          border: 1px solid #ff4d4d;
          overflow-wrap: anywhere;
        }

        /* МОБИЛЬНАЯ ВЕРСИЯ */
        @media (max-width: 700px) {
          .chat-layout {
            /*
              60px — верхняя панель сайта.
              60px — нижняя навигация сайта.
            */
            height: calc(
              100dvh - 120px - env(safe-area-inset-bottom)
            );
            width: 100%;
            position: relative;
            overflow: hidden;
          }

          /* Список чатов скрыт, пока открыт диалог */
          .conversation-list {
            display: none;
            width: 100%;
            min-width: 0;
            max-width: none;
            height: 100%;
            border-right: 0;
          }

          /* На экране списка показываем только список */
          .chat-layout.chat-list-open .conversation-list {
            display: flex;
          }

          .chat-layout.chat-list-open .chat-window {
            display: none;
          }

          /* При открытом диалоге список полностью скрываем */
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
            padding: 16px;
          }

          .chat-header {
            min-height: 65px;
            padding: 10px 14px;
            gap: 10px;
          }

          .back-button {
            display: block;
          }

          .header-avatar {
            width: 38px;
            height: 38px;
            min-width: 38px;
          }

          .messages-container {
            flex: 1;
            min-height: 0;
            padding: 12px;
          }

          .message-row {
            max-width: 85%;
          }

          .message-form {
            padding: 10px;
            padding-bottom: max(
              10px,
              env(safe-area-inset-bottom)
            );
            gap: 7px;
          }

          .message-form input {
            font-size: 14px;
          }

          .send-button {
            padding: 0 13px;
            font-size: 12px;
            min-height: 42px;
          }
        }
      `}</style>
    </div>
  )
}

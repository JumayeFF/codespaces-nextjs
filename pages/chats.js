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
  const [sidebarWidth, setSidebarWidth] = useState(300)

  const router = useRouter()
  const messagesEndRef = useRef(null)
  const { user: targetUserId } = router.query

  const startResizing = (mouseDownEvent) => {
    mouseDownEvent.preventDefault()

    const startX = mouseDownEvent.clientX
    const startWidth = sidebarWidth

    const doDrag = (mouseMoveEvent) => {
      const newWidth = startWidth + (mouseMoveEvent.clientX - startX)

      if (newWidth >= 80 && newWidth <= 500) {
        setSidebarWidth(newWidth)
      }
    }

    const stopDrag = () => {
      document.removeEventListener('mousemove', doDrag)
      document.removeEventListener('mouseup', stopDrag)
    }

    document.addEventListener('mousemove', doDrag)
    document.addEventListener('mouseup', stopDrag)
  }

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: 'smooth',
      })
    }, 100)
  }, [])

  useEffect(() => {
    let isActive = true

    const initChats = async () => {
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser()

        if (!isActive) return

        if (userError || !userData?.user) {
          router.replace('/login')
          return
        }

        const currentUser = userData.user
        setUser(currentUser)

        const { data: conversationsData, error: conversationsError } =
          await supabase
            .from('conversations')
            .select('*')
            .or(
              `participant_one.eq.${currentUser.id},participant_two.eq.${currentUser.id}`
            )
            .order('updated_at', { ascending: false })

        if (!isActive) return

        if (conversationsError) {
          setError('Не удалось загрузить чаты: ' + conversationsError.message)
          setLoading(false)
          return
        }

        const loadedConversations = conversationsData || []
        setConversations(loadedConversations)

        const participantIds = loadedConversations.map((conversation) =>
          conversation.participant_one === currentUser.id
            ? conversation.participant_two
            : conversation.participant_one
        )

        const uniqueParticipantIds = [...new Set(participantIds)]

        if (uniqueParticipantIds.length > 0) {
          const { data: profilesData, error: profilesError } = await supabase
            .from('profiles')
            .select('id, display_name, username')
            .in('id', uniqueParticipantIds)

          if (!isActive) return

          if (!profilesError && profilesData) {
            const profilesMap = {}

            profilesData.forEach((profile) => {
              profilesMap[profile.id] = profile
            })

            setProfiles(profilesMap)
          }
        }

        if (targetUserId) {
          const existingConversation = loadedConversations.find(
            (conversation) =>
              (conversation.participant_one === currentUser.id &&
                conversation.participant_two === targetUserId) ||
              (conversation.participant_two === currentUser.id &&
                conversation.participant_one === targetUserId)
          )

          if (existingConversation) {
            setActiveConversation(existingConversation)
          } else {
            const { data: conversationData, error: conversationError } =
              await supabase.rpc('get_or_create_conversation', {
                p_user_a_id: currentUser.id,
                p_user_b_id: targetUserId,
              })

            if (!isActive) return

            if (conversationError || !conversationData) {
              setError(
                'Не удалось создать чат: ' +
                  (conversationError?.message || 'Попробуйте позже')
              )
            } else {
              const newConversation = Array.isArray(conversationData)
                ? conversationData[0]
                : conversationData

              setConversations((previousConversations) => [
                newConversation,
                ...previousConversations,
              ])

              setActiveConversation(newConversation)

              const { data: targetProfile } = await supabase
                .from('profiles')
                .select('id, display_name, username')
                .eq('id', targetUserId)
                .maybeSingle()

              if (!isActive) return

              if (targetProfile) {
                setProfiles((previousProfiles) => ({
                  ...previousProfiles,
                  [targetUserId]: targetProfile,
                }))
              }
            }
          }
        } else if (loadedConversations.length > 0) {
          setActiveConversation(loadedConversations[0])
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
  }, [targetUserId, router])

  useEffect(() => {
    if (!activeConversation || !user) return

    let isActive = true

    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', activeConversation.id)
        .order('created_at', { ascending: true })

      if (!isActive) return

      if (error) {
        setError('Не удалось загрузить сообщения: ' + error.message)
        return
      }

      setMessages(data || [])
      scrollToBottom()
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
          setMessages((previousMessages) => {
            const alreadyExists = previousMessages.some(
              (message) => message.id === payload.new.id
            )

            if (alreadyExists) {
              return previousMessages
            }

            return [...previousMessages, payload.new]
          })

          scrollToBottom()
        }
      )
      .subscribe()

    return () => {
      isActive = false
      supabase.removeChannel(channel)
    }
  }, [activeConversation, user, scrollToBottom])

  const handleSendMessage = async (event) => {
    event.preventDefault()

    const messageText = newMessage.trim()

    if (!messageText || !activeConversation || !user || sending) return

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

      await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', activeConversation.id)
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
      <div
        style={{
          color: 'var(--neon-blue)',
          textAlign: 'center',
          marginTop: '20vh',
        }}
      >
        Загрузка чатов...
      </div>
    )
  }

  return (
    <div
      style={{
        height: 'calc(100vh - 60px)',
        display: 'flex',
        background: 'var(--bg-deep)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${sidebarWidth}px`,
          minWidth: '80px',
          maxWidth: '500px',
          borderRight: '1px solid var(--border-glow)',
          display: 'flex',
          flexDirection: 'column',
          background: 'rgba(20, 15, 35, 0.5)',
          transition: 'width 0.1s ease',
        }}
      >
        <div
          style={{
            padding: '20px',
            borderBottom: '1px solid var(--border-glow)',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          {sidebarWidth > 100 ? (
            <h2
              style={{
                margin: 0,
                fontSize: '18px',
                color: 'var(--neon-blue)',
              }}
            >
              Чаты
            </h2>
          ) : (
            <span style={{ fontSize: '18px' }}>💬</span>
          )}
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'hidden',
          }}
        >
          {conversations.length === 0 ? (
            <p
              style={{
                textAlign: 'center',
                color: 'var(--text-muted)',
                marginTop: '20px',
              }}
            >
              Нет чатов
            </p>
          ) : (
            conversations.map((conversation) => {
              const otherId =
                conversation.participant_one === user.id
                  ? conversation.participant_two
                  : conversation.participant_one

              const otherProfile = profiles[otherId]
              const isActive = activeConversation?.id === conversation.id

              return (
                <div
                  key={conversation.id}
                  onClick={() => setActiveConversation(conversation)}
                  style={{
                    padding:
                      sidebarWidth > 100 ? '15px 20px' : '15px 10px',
                    cursor: 'pointer',
                    background: isActive
                      ? 'rgba(138, 43, 226, 0.2)'
                      : 'transparent',
                    borderLeft: isActive
                      ? '3px solid var(--neon-purple)'
                      : '3px solid transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent:
                      sidebarWidth > 100 ? 'flex-start' : 'center',
                    gap: '10px',
                    transition: 'background 0.2s',
                  }}
                >
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      background:
                        'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'white',
                      fontWeight: 'bold',
                      flexShrink: 0,
                      marginLeft: '10px',
                    }}
                  >
                    {otherProfile?.display_name?.charAt(0).toUpperCase() ||
                      '?'}
                  </div>

                  {sidebarWidth > 100 && (
                    <div
                      style={{
                        overflow: 'hidden',
                        textAlign: 'left',
                        flex: 1,
                      }}
                    >
                      <p
                        style={{
                          margin: 0,
                          color: 'var(--text-main)',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {otherProfile?.display_name || 'Пользователь'}
                      </p>

                      <p
                        style={{
                          margin: 0,
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {otherProfile?.username
                          ? `@${otherProfile.username}`
                          : ''}
                      </p>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>

      <div
        onMouseDown={startResizing}
        style={{
          width: '5px',
          cursor: 'col-resize',
          background: 'rgba(255,255,255,0.05)',
          transition: 'background 0.2s',
          zIndex: 10,
        }}
        onMouseEnter={(event) => {
          event.currentTarget.style.background = 'var(--neon-blue)'
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.background =
            'rgba(255,255,255,0.05)'
        }}
      />

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {activeConversation ? (
          <>
            <div
              style={{
                padding: '20px',
                borderBottom: '1px solid var(--border-glow)',
                display: 'flex',
                alignItems: 'center',
                gap: '15px',
                background: 'rgba(20, 15, 35, 0.5)',
              }}
            >
              {(() => {
                const otherId =
                  activeConversation.participant_one === user.id
                    ? activeConversation.participant_two
                    : activeConversation.participant_one

                const otherProfile = profiles[otherId]

                return (
                  <>
                    <div
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background:
                          'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'white',
                        fontWeight: 'bold',
                      }}
                    >
                      {otherProfile?.display_name?.charAt(0).toUpperCase() ||
                        '?'}
                    </div>

                    <div>
                      <h3
                        style={{
                          margin: 0,
                          color: 'var(--text-main)',
                        }}
                      >
                        {otherProfile?.display_name || 'Пользователь'}
                      </h3>

                      {otherProfile?.username && (
                        <Link
                          href={`/user/${encodeURIComponent(
                            otherProfile.username
                          )}`}
                          style={{
                            color: 'var(--neon-blue)',
                            fontSize: '12px',
                            textDecoration: 'none',
                          }}
                        >
                          Посмотреть профиль
                        </Link>
                      )}
                    </div>
                  </>
                )
              })()}
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              {messages.map((message) => {
                const isMine = message.sender_id === user.id

                return (
                  <div
                    key={message.id}
                    style={{
                      alignSelf: isMine ? 'flex-end' : 'flex-start',
                      maxWidth: '70%',
                    }}
                  >
                    <div
                      style={{
                        background: isMine
                          ? 'linear-gradient(90deg, var(--neon-purple) 0%, var(--neon-blue) 100%)'
                          : 'var(--bg-card)',
                        padding: '10px 15px',
                        borderRadius: '15px',
                        borderBottomRightRadius: isMine ? '2px' : '15px',
                        borderBottomLeftRadius: isMine ? '15px' : '2px',
                        color: isMine ? '#fff' : 'var(--text-main)',
                        border: isMine
                          ? 'none'
                          : '1px solid var(--border-glow)',
                      }}
                    >
                      {message.content}
                    </div>

                    <p
                      style={{
                        margin: '3px 0 0 0',
                        fontSize: '10px',
                        color: 'var(--text-muted)',
                        textAlign: isMine ? 'right' : 'left',
                      }}
                    >
                      {new Date(message.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                )
              })}

              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={handleSendMessage}
              style={{
                padding: '20px',
                borderTop: '1px solid var(--border-glow)',
                background: 'rgba(20, 15, 35, 0.8)',
              }}
            >
              {error && (
                <div
                  style={{
                    marginBottom: '10px',
                    padding: '10px',
                    borderRadius: '8px',
                    background: 'rgba(255, 77, 77, 0.1)',
                    color: '#ff4d4d',
                    border: '1px solid #ff4d4d',
                  }}
                >
                  {error}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                }}
              >
                <input
                  type="text"
                  value={newMessage}
                  onChange={(event) => setNewMessage(event.target.value)}
                  placeholder="Напишите сообщение..."
                  className="pandora-input"
                  style={{
                    margin: 0,
                  }}
                />

                <button
                  type="submit"
                  disabled={sending}
                  className="pandora-button"
                  style={{
                    width: 'auto',
                    padding: '0 25px',
                    margin: 0,
                  }}
                >
                  {sending ? '...' : 'Отправить'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
            }}
          >
            Выберите чат или начните новый
          </div>
        )}
      </div>
    </div>
  )
}
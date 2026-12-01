import { useState, useEffect, useRef } from 'react'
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
  const [profiles, setProfiles] = useState({})
  const [sidebarWidth, setSidebarWidth] = useState(300) // Ширина левой панели
  const router = useRouter()
  const messagesEndRef = useRef(null)
  const { user: targetUserId } = router.query

  // Логика перетаскивания панели
  const startResizing = (mouseDownEvent) => {
    mouseDownEvent.preventDefault()
    const startX = mouseDownEvent.clientX
    const startWidth = sidebarWidth

    const doDrag = (mouseMoveEvent) => {
      const newWidth = startWidth + (mouseMoveEvent.clientX - startX)
      if (newWidth >= 80 && newWidth <= 500) { // Ограничения ширины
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

  useEffect(() => {
    const initChats = async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      if (!currentUser) { router.push('/login'); return }
      setUser(currentUser)

      const { data: convs, error } = await supabase
        .from('conversations')
        .select('*')
        .or(`participant_one.eq.${currentUser.id},participant_two.eq.${currentUser.id}`)
        .order('updated_at', { ascending: false })

      if (error) console.error(error)
      setConversations(convs || [])

      if (convs && convs.length > 0) {
        const participantIds = convs.map(c => c.participant_one === currentUser.id ? c.participant_two : c.participant_one)
        const uniqueIds = [...new Set(participantIds)]
        
        const { data: profilesData } = await supabase.from('profiles').select('id, display_name, username').in('id', uniqueIds)
        const profilesMap = {}
        if (profilesData) profilesData.forEach(p => { profilesMap[p.id] = p })
        setProfiles(profilesMap)
      }

      if (targetUserId) {
        let existingConv = convs?.find(c => 
          (c.participant_one === currentUser.id && c.participant_two === targetUserId) ||
          (c.participant_two === currentUser.id && c.participant_one === targetUserId)
        )

        if (!existingConv) {
          const [p1, p2] = [currentUser.id, targetUserId].sort()
          const { data: newConv, error: createError } = await supabase
            .from('conversations')
            .insert([{ participant_one: p1, participant_two: p2 }])
            .select()
            .single()
          
          if (!createError) {
            existingConv = newConv
            setConversations(prev => [newConv, ...prev])
            const { data: targetProfile } = await supabase.from('profiles').select('*').eq('id', targetUserId).single()
            if (targetProfile) setProfiles(prev => ({ ...prev, [targetUserId]: targetProfile }))
          }
        }
        
        if (existingConv) setActiveConversation(existingConv)
      } else if (convs && convs.length > 0) {
        setActiveConversation(convs[0])
      }

      setLoading(false)
    }
    initChats()
  }, [targetUserId, router])

  useEffect(() => {
    if (!activeConversation || !user) return

    const fetchMessages = async () => {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', activeConversation.id)
        .order('created_at', { ascending: true })
      setMessages(data || [])
      scrollToBottom()
    }
    fetchMessages()

    const channel = supabase
      .channel(`chat_${activeConversation.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${activeConversation.id}` }, (payload) => {
        setMessages(prev => [...prev, payload.new])
        scrollToBottom()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [activeConversation, user])

  const scrollToBottom = () => {
    setTimeout(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, 100)
  }

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!newMessage.trim() || !activeConversation) return

    const { error } = await supabase
      .from('messages')
      .insert([{ conversation_id: activeConversation.id, sender_id: user.id, content: newMessage }])
    
    if (!error) {
      setNewMessage('')
      await supabase.from('conversations').update({ updated_at: new Date() }).eq('id', activeConversation.id)
    } else {
      alert('Ошибка отправки: ' + error.message)
    }
  }

  if (loading) return <div style={{ color: 'var(--neon-blue)', textAlign: 'center', marginTop: '20vh' }}>Загрузка чатов...</div>

  return (
    <div style={{ height: 'calc(100vh - 60px)', display: 'flex', background: 'var(--bg-deep)', overflow: 'hidden' }}>
      
      {/* Левая панель: Список чатов */}
      <div style={{ 
        width: `${sidebarWidth}px`, 
        minWidth: '80px',
        maxWidth: '500px',
        borderRight: '1px solid var(--border-glow)', 
        display: 'flex', 
        flexDirection: 'column', 
        background: 'rgba(20, 15, 35, 0.5)',
        transition: 'width 0.1s ease' // Плавное изменение ширины
      }}>
        <div style={{ padding: '20px', borderBottom: '1px solid var(--border-glow)', display: 'flex', justifyContent: 'center' }}>
          {sidebarWidth > 100 ? (
            <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--neon-blue)' }}>Чаты</h2>
          ) : (
            <span style={{ fontSize: '18px' }}>💬</span>
          )}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
          {conversations.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '20px' }}>Нет чатов</p>
          ) : (
            conversations.map(conv => {
              const otherId = conv.participant_one === user.id ? conv.participant_two : conv.participant_one
              const otherProfile = profiles[otherId]
              const isActive = activeConversation?.id === conv.id

              return (
                <div 
                  key={conv.id} 
                  onClick={() => setActiveConversation(conv)}
                  style={{
                    padding: sidebarWidth > 100 ? '15px 20px' : '15px 10px',
                    cursor: 'pointer',
                    background: isActive ? 'rgba(138, 43, 226, 0.2)' : 'transparent',
                    borderLeft: isActive ? '3px solid var(--neon-purple)' : '3px solid transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: sidebarWidth > 100 ? 'flex-start' : 'center',
                    gap: '10px',
                    transition: 'background 0.2s'
                  }}
                >
                  {/* Аватарка с отступом слева */}
                  <div style={{ 
                    width: '40px', 
                    height: '40px', 
                    borderRadius: '50%', 
                    background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    color: 'white', 
                    fontWeight: 'bold', 
                    flexShrink: 0,
                    marginLeft: '10px' // <--- ВОТ ОТСТУП
                  }}>
                    {otherProfile?.display_name?.charAt(0).toUpperCase() || '?'}
                  </div>
                  {sidebarWidth > 100 && (
                    <div style={{ overflow: 'hidden', textAlign: 'left', flex: 1 }}>
                      <p style={{ margin: 0, color: 'var(--text-main)', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{otherProfile?.display_name || 'Пользователь'}</p>
                      <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>@{otherProfile?.username}</p>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Разделитель (для перетаскивания) */}
      <div 
        onMouseDown={startResizing}
        style={{ 
          width: '5px', 
          cursor: 'col-resize', 
          background: 'rgba(255,255,255,0.05)', 
          transition: 'background 0.2s',
          zIndex: 10
        }}
        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--neon-blue)'}
        onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
      />

      {/* Правая панель: Окно чата */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {activeConversation ? (
          <>
            <div style={{ padding: '20px', borderBottom: '1px solid var(--border-glow)', display: 'flex', alignItems: 'center', gap: '15px', background: 'rgba(20, 15, 35, 0.5)' }}>
              {(() => {
                const otherId = activeConversation.participant_one === user.id ? activeConversation.participant_two : activeConversation.participant_one
                const otherProfile = profiles[otherId]
                return (
                  <>
                    <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 'bold' }}>
                      {otherProfile?.display_name?.charAt(0).toUpperCase() || '?'}
                    </div>
                    <div>
                      <h3 style={{ margin: 0, color: 'var(--text-main)' }}>{otherProfile?.display_name}</h3>
                      <Link href={`/user/${otherProfile?.username}`} style={{ color: 'var(--neon-blue)', fontSize: '12px', textDecoration: 'none' }}>Посмотреть профиль</Link>
                    </div>
                  </>
                )
              })()}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {messages.map(msg => {
                const isMine = msg.sender_id === user.id
                return (
                  <div key={msg.id} style={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '70%' }}>
                    <div style={{ background: isMine ? 'linear-gradient(90deg, var(--neon-purple) 0%, var(--neon-blue) 100%)' : 'var(--bg-card)', padding: '10px 15px', borderRadius: '15px', borderBottomRightRadius: isMine ? '2px' : '15px', borderBottomLeftRadius: isMine ? '15px' : '2px', color: isMine ? '#fff' : 'var(--text-main)', border: isMine ? 'none' : '1px solid var(--border-glow)' }}>
                      {msg.content}
                    </div>
                    <p style={{ margin: '3px 0 0 0', fontSize: '10px', color: 'var(--text-muted)', textAlign: isMine ? 'right' : 'left' }}>
                      {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                )
              })}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSendMessage} style={{ padding: '20px', borderTop: '1px solid var(--border-glow)', background: 'rgba(20, 15, 35, 0.8)' }}>
              <div style={{ display: 'flex', gap: '10px' }}>
                <input 
                  type="text" 
                  value={newMessage} 
                  onChange={(e) => setNewMessage(e.target.value)} 
                  placeholder="Напишите сообщение..." 
                  className="pandora-input" 
                  style={{ margin: 0 }}
                />
                <button type="submit" className="pandora-button" style={{ width: 'auto', padding: '0 25px', margin: 0 }}>Отправить</button>
              </div>
            </form>
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
            Выберите чат или начните новый
          </div>
        )}
      </div>
    </div>
  )
}
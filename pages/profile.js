import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Profile() {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [posts, setPosts] = useState([])
  const [likes, setLikes] = useState([]) 
  const [subscriptions, setSubscriptions] = useState([])
  const [newPostContent, setNewPostContent] = useState('')
  const [isSubscribersOnly, setIsSubscribersOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [isPublishing, setIsPublishing] = useState(false)
  
  const [notifications, setNotifications] = useState([])
  const [showNotifications, setShowNotifications] = useState(false)
  
  const router = useRouter()

  const loadPosts = async (currentUser) => {
    const { data: postsData, error: postsError } = await supabase
      .from('posts')
      .select('*')
      .order('created_at', { ascending: false })
    
    if (postsError) return []

    const { data: likesData } = await supabase.from('likes').select('*')
    setLikes(likesData || [])

    const { data: subsData } = await supabase.from('subscriptions').select('*').eq('follower_id', currentUser.id)
    setSubscriptions(subsData || [])

    const authorIds = [...new Set(postsData.map(p => p.user_id))]
    
    // Добавили username в выборку
    const { data: profilesData } = await supabase.from('profiles').select('id, display_name, username').in('id', authorIds)

    const profilesMap = {}
    if (profilesData) profilesData.forEach(p => { profilesMap[p.id] = p })

    return postsData.map(post => ({ 
      ...post, 
      author_name: profilesMap[post.user_id]?.display_name || 'Аноним',
      author_username: profilesMap[post.user_id]?.username || 'unknown'
    }))
  }

  useEffect(() => {
    let channel = null
    const fetchData = async () => {
      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (!authUser) { router.push('/login'); return }
      setUser(authUser)
      
      const { data: profileData } = await supabase.from('profiles').select('*').eq('id', authUser.id).single()
      const { data: walletData } = await supabase.from('wallets').select('*').eq('user_id', authUser.id).single()
      setProfile(profileData)
      setWallet(walletData)

      const { data: notifs } = await supabase.from('notifications').select('*').eq('recipient_id', authUser.id).order('created_at', { ascending: false }).limit(20)
      setNotifications(notifs || [])

      const loadedPosts = await loadPosts(authUser)
      setPosts(loadedPosts)
      setLoading(false)

      channel = supabase.channel('public:notifications').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${authUser.id}` }, (payload) => {
        setNotifications((prev) => [payload.new, ...prev])
      }).subscribe()
    }
    fetchData()
    return () => { if (channel) supabase.removeChannel(channel) }
  }, [router])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  const handlePublish = async (e) => {
    e.preventDefault()
    if (!newPostContent.trim()) return
    setIsPublishing(true)
    
    const { error } = await supabase.from('posts').insert([{ 
      user_id: user.id, 
      content: newPostContent, 
      visibility: isSubscribersOnly ? 'followers' : 'public' 
    }])
    
    if (!error) {
      setNewPostContent('')
      setIsSubscribersOnly(false)
      const updatedPosts = await loadPosts(user)
      setPosts(updatedPosts)
    }
    setIsPublishing(false)
  }

  const handleToggleLike = async (postId) => {
    const existingLike = likes.find(l => l.post_id === postId && l.user_id === user.id)
    if (existingLike) {
      await supabase.from('likes').delete().match({ post_id: postId, user_id: user.id })
      setLikes(likes.filter(l => !(l.post_id === postId && l.user_id === user.id)))
    } else {
      const { data } = await supabase.from('likes').insert([{ post_id: postId, user_id: user.id }]).select()
      if (data) setLikes([...likes, data[0]])
    }
  }

  const handleSubscribe = async (authorId) => {
    if (wallet.balance < 50) {
      alert('Недостаточно средств для подписки (нужно 50 TMT)')
      return
    }

    const confirm = window.confirm(`Подписаться на автора за 50 TMT?`)
    if (!confirm) return

    const { error: transferError } = await supabase.rpc('transfer_funds', {
      p_recipient_id: authorId,
      p_amount: 50,
      p_reason: 'Оплата подписки'
    })

    if (transferError) {
      alert('Ошибка оплаты: ' + transferError.message)
      return
    }

    const { error: subError } = await supabase
      .from('subscriptions')
      .insert([{ follower_id: user.id, following_id: authorId }])

    if (subError) {
      alert('Ошибка подписки: ' + subError.message)
    } else {
      const { data: newWallet } = await supabase.from('wallets').select('*').eq('user_id', user.id).single()
      setWallet(newWallet)
      
      const { data: newSubs } = await supabase.from('subscriptions').select('*').eq('follower_id', user.id)
      setSubscriptions(newSubs)
      
      const updatedPosts = await loadPosts(user)
      setPosts(updatedPosts)

      alert('Вы успешно подписались!')
    }
  }

  const markAsRead = async () => {
    await supabase.rpc('mark_notifications_read')
    setNotifications(notifications.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
  }

  if (loading) return <div style={{ color: 'var(--neon-blue)', textAlign: 'center', marginTop: '20vh' }}>Загрузка...</div>

  const unreadCount = notifications.filter(n => !n.read_at).length

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '50px', paddingBottom: '50px' }}>
      
      <div style={{ position: 'absolute', top: '20px', right: '20px', display: 'flex', gap: '15px', alignItems: 'center' }}>
        
        {/* Кнопка Настройки */}
        <Link href="/settings" style={{ textDecoration: 'none' }}>
          <button className="pandora-button" style={{ width: 'auto', padding: '10px 20px', background: 'rgba(0, 240, 255, 0.1)', color: 'var(--neon-blue)', border: '1px solid var(--neon-blue)', boxShadow: 'none' }}>⚙️ Настройки</button>
        </Link>

        {/* Колокольчик */}
        <div style={{ position: 'relative' }}>
          <button onClick={() => { setShowNotifications(!showNotifications); if(!showNotifications) markAsRead(); }} style={{ background: 'var(--bg-card)', border: '1px solid var(--neon-blue)', borderRadius: '50%', width: '45px', height: '45px', fontSize: '20px', cursor: 'pointer', position: 'relative', boxShadow: '0 0 10px rgba(0,240,255,0.2)' }}>
            🔔
            {unreadCount > 0 && (<span style={{ position: 'absolute', top: '-5px', right: '-5px', background: 'var(--neon-purple)', color: 'white', borderRadius: '50%', padding: '2px 6px', fontSize: '12px', fontWeight: 'bold' }}>{unreadCount}</span>)}
          </button>
          {showNotifications && (
            <div style={{ position: 'absolute', top: '55px', right: 0, width: '300px', background: 'var(--bg-card)', border: '1px solid var(--neon-purple)', borderRadius: '12px', padding: '15px', zIndex: 50, maxHeight: '400px', overflowY: 'auto', backdropFilter: 'blur(10px)' }}>
              <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', color: 'var(--neon-blue)' }}>Уведомления</h3>
              {notifications.length === 0 ? (<p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Нет уведомлений</p>) : (notifications.map(n => (
                <div key={n.id} style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.1)', fontSize: '14px' }}>
                  <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--text-main)' }}>{n.title}</p>
                  <p style={{ margin: '3px 0 0 0', color: 'var(--text-muted)', fontSize: '12px' }}>{new Date(n.created_at).toLocaleString()}</p>
                </div>
              )))}
            </div>
          )}
        </div>
        <button onClick={handleLogout} className="pandora-button" style={{ width: 'auto', padding: '10px 20px', background: 'rgba(255, 77, 77, 0.2)', color: '#ff4d4d', boxShadow: 'none' }}>Выйти</button>
      </div>

      <div className="pandora-card" style={{ maxWidth: '600px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '20px' }}>
          <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '32px', boxShadow: '0 0 20px rgba(0, 240, 255, 0.3)' }}>
            {profile?.display_name?.charAt(0).toUpperCase() || '?'}
          </div>
          <div>
            <h2 style={{ margin: '0 0 5px 0', color: 'var(--text-main)' }}>{profile?.display_name}</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>@{profile?.username}</p>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '12px', textTransform: 'uppercase' }}>Баланс</p>
            <div style={{ fontSize: '24px', fontWeight: '800', color: 'var(--neon-blue)' }}>{wallet?.balance || 0} TMT</div>
          </div>
        </div>
      </div>

      <div className="pandora-card" style={{ maxWidth: '600px', marginBottom: '20px', padding: '20px' }}>
        <form onSubmit={handlePublish} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <textarea placeholder="Что нового на Пандоре?" value={newPostContent} onChange={(e) => setNewPostContent(e.target.value)} className="pandora-input" style={{ minHeight: '100px', resize: 'vertical' }} maxLength={10000} />
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input type="checkbox" id="subOnly" checked={isSubscribersOnly} onChange={(e) => setIsSubscribersOnly(e.target.checked)} style={{ width: '20px', height: '20px', cursor: 'pointer' }} />
            <label htmlFor="subOnly" style={{ color: 'var(--neon-blue)', cursor: 'pointer', fontSize: '14px' }}>🔒 Только для подписчиков (50 TMT)</label>
          </div>

          <button type="submit" disabled={isPublishing} className="pandora-button" style={{ width: 'auto', alignSelf: 'flex-end', padding: '10px 30px' }}>
            {isPublishing ? 'Публикация...' : 'Опубликовать'}
          </button>
        </form>
      </div>

      <div style={{ width: '100%', maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {posts.map((post) => {
          const postLikes = likes.filter(l => l.post_id === post.id)
          const isLikedByMe = postLikes.some(l => l.user_id === user.id)
          
          const isSubscribedToAuthor = subscriptions.some(s => s.following_id === post.user_id)
          const isMyPost = post.user_id === user.id
          const canView = post.visibility === 'public' || isSubscribedToAuthor || isMyPost

          return (
            <div key={post.id} className="pandora-card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '15px' }}>
                
                <Link href={`/user/${post.author_username}`} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(45deg, #333, #555)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', color: 'white' }}>
                    {post.author_name?.charAt(0).toUpperCase() || '?'}
                  </div>
                  <div>
                    <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--neon-blue)' }}>{post.author_name} {post.visibility === 'followers' && '🔒'}</p>
                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>{new Date(post.created_at).toLocaleString()}</p>
                  </div>
                </Link>
              </div>
              
              <Link href={`/post/${post.id}`} style={{ textDecoration: 'none' }}>
                {canView ? (
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: '1.5', marginBottom: '15px', color: 'var(--text-main)' }}>{post.content}</p>
                ) : (
                  <div style={{ background: 'rgba(0,0,0,0.5)', padding: '20px', borderRadius: '10px', textAlign: 'center', marginBottom: '15px', border: '1px dashed var(--neon-purple)', cursor: 'pointer' }}>
                    <p style={{ color: 'var(--neon-purple)', margin: '0 0 10px 0', fontWeight: 'bold', fontSize: '18px' }}>🔒 Контент скрыт</p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '14px', margin: 0 }}>Подпишитесь на автора, чтобы увидеть этот пост.</p>
                  </div>
                )}
              </Link>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {canView && (
                  <button onClick={() => handleToggleLike(post.id)} style={{ background: 'none', border: '1px solid var(--neon-blue)', color: isLikedByMe ? '#fff' : 'var(--neon-blue)', backgroundColor: isLikedByMe ? 'rgba(0, 240, 255, 0.2)' : 'transparent', padding: '5px 15px', borderRadius: '20px', cursor: 'pointer', transition: 'all 0.3s' }}>
                    ❤️ {postLikes.length > 0 ? postLikes.length : ''}
                  </button>
                )}
                
                {!canView && (
                   <button onClick={() => handleSubscribe(post.user_id)} className="pandora-button" style={{ width: 'auto', padding: '8px 20px', fontSize: '14px' }}>
                     Подписаться за 50 TMT
                   </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
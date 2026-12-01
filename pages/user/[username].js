import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function UserProfile() {
  const [profile, setProfile] = useState(null)
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [wallet, setWallet] = useState(null)
  const [currentUser, setCurrentUser] = useState(null)
  const [subscriptions, setSubscriptions] = useState([])
  const router = useRouter()
  const { username } = router.query

  useEffect(() => {
    if (!username) return

    const fetchUserData = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      setCurrentUser(user)
      
      if (user) {
        const { data: walletData } = await supabase.from('wallets').select('*').eq('user_id', user.id).single()
        setWallet(walletData)
        const { data: subs } = await supabase.from('subscriptions').select('*').eq('follower_id', user.id)
        setSubscriptions(subs || [])
      }

      // Ищем профиль по username
      const { data: profileData, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('username', username)
        .single()

      if (error || !profileData) {
        setLoading(false)
        return
      }

      // Если это наш профиль — перекидываем на /profile
      if (user && profileData.id === user.id) {
        router.push('/profile')
        return
      }

      setProfile(profileData)

      // Загружаем посты этого пользователя
      const { data: postsData } = await supabase
        .from('posts')
        .select('*')
        .eq('user_id', profileData.id)
        .order('created_at', { ascending: false })
      
      setPosts(postsData || [])
      setLoading(false)
    }
    fetchUserData()
  }, [username, router])

  const handleSubscribe = async (authorId) => {
    if (!wallet || wallet.balance < 50) {
      alert('Недостаточно средств (нужно 50 TMT)')
      return
    }
    const confirm = window.confirm(`Подписаться за 50 TMT?`)
    if (!confirm) return

    const { error } = await supabase.rpc('transfer_funds', {
      p_recipient_id: authorId, p_amount: 50, p_reason: 'Подписка'
    })

    if (error) return alert('Ошибка: ' + error.message)

    await supabase.from('subscriptions').insert([{ follower_id: currentUser.id, following_id: authorId }])
    alert('Успешно подписались!')
    window.location.reload()
  }

  if (loading) return <div style={{ color: 'var(--neon-blue)', textAlign: 'center', marginTop: '20vh' }}>Загрузка...</div>
  if (!profile) return <div style={{ color: 'var(--text-main)', textAlign: 'center', marginTop: '20vh' }}>Пользователь не найден</div>

  const isSubscribed = subscriptions.some(s => s.following_id === profile.id)
  const isMe = currentUser?.id === profile.id

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '50px', paddingBottom: '50px' }}>
      
      <div style={{ position: 'absolute', top: '20px', left: '20px' }}>
        <Link href="/" style={{ color: 'var(--neon-blue)', textDecoration: 'none' }}>← Назад в ленту</Link>
      </div>

      <div className="pandora-card" style={{ maxWidth: '600px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '32px' }}>
            {profile.display_name?.charAt(0).toUpperCase() || '?'}
          </div>
          <div>
            <h2 style={{ margin: '0 0 5px 0', color: 'var(--text-main)' }}>{profile.display_name}</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>@{profile.username}</p>
          </div>
          
          {/* Кнопки действий (Написать и Подписаться) */}
          {!isMe && (
            <div style={{ display: 'flex', gap: '10px', marginLeft: 'auto' }}>
              <button onClick={() => router.push(`/chats?user=${profile.id}`)} className="pandora-button" style={{ width: 'auto', padding: '10px 20px', background: 'rgba(0, 240, 255, 0.2)', color: 'var(--neon-blue)', border: '1px solid var(--neon-blue)', boxShadow: 'none' }}>
                💬 Написать
              </button>
              <button onClick={() => handleSubscribe(profile.id)} className="pandora-button" style={{ width: 'auto', padding: '10px 20px', background: isSubscribed ? 'rgba(0, 240, 255, 0.2)' : 'linear-gradient(90deg, var(--neon-purple) 0%, var(--neon-blue) 100%)' }}>
                {isSubscribed ? 'Вы подписаны' : 'Подписаться'}
              </button>
            </div>
          )}
        </div>
      </div>

      <div style={{ width: '100%', maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <h3 style={{ color: 'var(--neon-blue)', marginBottom: '0' }}>Посты</h3>
        {posts.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>У этого пользователя пока нет постов.</p>
        ) : (
          posts.map(post => {
            const canView = post.visibility === 'public' || isSubscribed || isMe
            return (
              <Link href={`/post/${post.id}`} key={post.id} style={{ textDecoration: 'none' }}>
                <div className="pandora-card" style={{ padding: '20px', cursor: 'pointer', transition: 'transform 0.2s' }} onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.02)'} onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}>
                  {post.visibility === 'followers' && <span style={{ color: 'var(--neon-purple)', fontSize: '12px', display: 'block', marginBottom: '10px' }}>🔒 Закрытый пост</span>}
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: '1.5', color: canView ? 'var(--text-main)' : 'var(--text-muted)' }}>
                    {canView ? (post.content.length > 150 ? post.content.substring(0, 150) + '...' : post.content) : 'Нажмите, чтобы открыть (требуется подписка)'}
                  </p>
                </div>
              </Link>
            )
          })
        )}
      </div>
    </div>
  )
}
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
  const [loading, setLoading] = useState(true)
  const [isPublishing, setIsPublishing] = useState(false)
  const [newPostContent, setNewPostContent] = useState('')
  const [isSubscribersOnly, setIsSubscribersOnly] = useState(false)
  
  const router = useRouter()

  const loadMyPosts = async (currentUser) => {
    // Загружаем ТОЛЬКО СВОИ посты
    const { data: postsData, error: postsError } = await supabase
      .from('posts')
      .select('*')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false })
    
    if (postsError) return []

    const { data: likesData } = await supabase.from('likes').select('*')
    setLikes(likesData || [])

    return postsData
  }

  useEffect(() => {
    const fetchData = async () => {
      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (!authUser) { router.push('/login'); return }
      setUser(authUser)
      
      const { data: profileData } = await supabase.from('profiles').select('*').eq('id', authUser.id).single()
      const { data: walletData } = await supabase.from('wallets').select('*').eq('user_id', authUser.id).single()
      setProfile(profileData)
      setWallet(walletData)

      const loadedPosts = await loadMyPosts(authUser)
      setPosts(loadedPosts)
      setLoading(false)
    }
    fetchData()
  }, [router])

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
      const updatedPosts = await loadMyPosts(user)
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

  if (loading) return <div style={{ color: 'var(--neon-blue)', textAlign: 'center', marginTop: '20vh' }}>Загрузка...</div>

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '50px', paddingBottom: '50px' }}>
      
      {/* Карточка профиля */}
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

      {/* Форма создания поста */}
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

      {/* Мои посты */}
      <div style={{ width: '100%', maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <h3 style={{ color: 'var(--neon-blue)', margin: '10px 0 0 0' }}>Мои посты</h3>
        {posts.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>У вас пока нет постов.</p>}
        
        {posts.map((post) => {
          const postLikes = likes.filter(l => l.post_id === post.id)
          const isLikedByMe = postLikes.some(l => l.user_id === user.id)
          
          return (
            <div key={post.id} className="pandora-card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '15px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(45deg, #333, #555)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', color: 'white' }}>
                  {profile?.display_name?.charAt(0).toUpperCase() || '?'}
                </div>
                <div>
                  <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--neon-blue)' }}>{profile?.display_name} {post.visibility === 'followers' && '🔒'}</p>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>{new Date(post.created_at).toLocaleString()}</p>
                </div>
              </div>
              
              <Link href={`/post/${post.id}`} style={{ textDecoration: 'none' }}>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: '1.5', marginBottom: '15px', color: 'var(--text-main)' }}>{post.content}</p>
              </Link>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button onClick={() => handleToggleLike(post.id)} style={{ background: 'none', border: '1px solid var(--neon-blue)', color: isLikedByMe ? '#fff' : 'var(--neon-blue)', backgroundColor: isLikedByMe ? 'rgba(0, 240, 255, 0.2)' : 'transparent', padding: '5px 15px', borderRadius: '20px', cursor: 'pointer', transition: 'all 0.3s' }}>
                  ❤️ {postLikes.length > 0 ? postLikes.length : ''}
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
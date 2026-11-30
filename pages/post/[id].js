import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function PostPage() {
  const [post, setPost] = useState(null)
  const [author, setAuthor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [wallet, setWallet] = useState(null)
  const [currentUser, setCurrentUser] = useState(null)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const router = useRouter()
  const { id } = router.query

  useEffect(() => {
    if (!id) return

    const fetchPost = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      setCurrentUser(user)
      
      if (user) {
        const { data: walletData } = await supabase.from('wallets').select('*').eq('user_id', user.id).single()
        setWallet(walletData)
      }

      // Загружаем пост
      const { data: postData, error } = await supabase.from('posts').select('*').eq('id', id).single()
      if (error || !postData) { setLoading(false); return }
      setPost(postData)

      // Загружаем автора
      const { data: authorData } = await supabase.from('profiles').select('*').eq('id', postData.user_id).single()
      setAuthor(authorData)

      // Проверяем подписку
      if (user && postData.user_id !== user.id) {
        const { data: sub } = await supabase.from('subscriptions').select('*').eq('follower_id', user.id).eq('following_id', postData.user_id).single()
        setIsSubscribed(!!sub)
      }
      setLoading(false)
    }
    fetchPost()
  }, [id])

  const handleSubscribe = async () => {
    if (!wallet || wallet.balance < 50) return alert('Недостаточно средств (нужно 50 TMT)')
    
    const { error } = await supabase.rpc('transfer_funds', { p_recipient_id: post.user_id, p_amount: 50, p_reason: 'Подписка' })
    if (error) return alert('Ошибка: ' + error.message)

    await supabase.from('subscriptions').insert([{ follower_id: currentUser.id, following_id: post.user_id }])
    alert('Вы подписались!')
    window.location.reload()
  }

  if (loading) return <div style={{ color: 'var(--neon-blue)', textAlign: 'center', marginTop: '20vh' }}>Загрузка...</div>
  if (!post) return <div style={{ color: 'var(--text-main)', textAlign: 'center', marginTop: '20vh' }}>Пост не найден</div>

  const canView = post.visibility === 'public' || isSubscribed || post.user_id === currentUser?.id

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '50px' }}>
      
      <div style={{ position: 'absolute', top: '20px', left: '20px' }}>
        <Link href="/profile" style={{ color: 'var(--neon-blue)', textDecoration: 'none' }}>← Назад</Link>
      </div>

      <div className="pandora-card" style={{ maxWidth: '600px', width: '100%' }}>
        {/* Шапка поста с автором */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginBottom: '20px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '15px' }}>
          <Link href={`/user/${author?.username}`} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '15px' }}>
            <div style={{ width: '50px', height: '50px', borderRadius: '50%', background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', color: 'white' }}>
              {author?.display_name?.charAt(0).toUpperCase()}
            </div>
            <div>
              <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--neon-blue)', fontSize: '18px' }}>{author?.display_name}</p>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>{new Date(post.created_at).toLocaleString()}</p>
            </div>
          </Link>
        </div>

        {canView ? (
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: '1.6', fontSize: '16px' }}>{post.content}</p>
        ) : (
          <div style={{ textAlign: 'center', padding: '40px 20px' }}>
            <h2 style={{ color: 'var(--neon-purple)', marginBottom: '10px' }}>🔒 Контент скрыт</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>Этот пост доступен только подписчикам автора.</p>
            <button onClick={handleSubscribe} className="pandora-button" style={{ width: 'auto', padding: '12px 30px' }}>
              Подписаться за 50 TMT
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
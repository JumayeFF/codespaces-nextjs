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
  const [subscribing, setSubscribing] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const { username } = router.query

  useEffect(() => {
    if (!username) return

    let isActive = true

    const fetchUserData = async () => {
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser()

        if (!isActive) return

        if (userError) {
          setError('Ошибка авторизации: ' + userError.message)
          setLoading(false)
          return
        }

        const user = userData?.user || null
        setCurrentUser(user)

        if (user) {
          const [walletResult, subscriptionsResult] = await Promise.all([
            supabase
              .from('wallets')
              .select('*')
              .eq('user_id', user.id)
              .maybeSingle(),
            supabase
              .from('subscriptions')
              .select('following_id')
              .eq('follower_id', user.id),
          ])

          if (!isActive) return

          if (walletResult.error) {
            console.error('Ошибка загрузки кошелька:', walletResult.error)
          } else {
            setWallet(walletResult.data)
          }

          if (subscriptionsResult.error) {
            console.error(
              'Ошибка загрузки подписок:',
              subscriptionsResult.error
            )
          } else {
            setSubscriptions(subscriptionsResult.data || [])
          }
        }

        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('username', username)
          .maybeSingle()

        if (!isActive) return

        if (profileError) {
          setError('Ошибка загрузки профиля: ' + profileError.message)
          setLoading(false)
          return
        }

        if (!profileData) {
          setLoading(false)
          return
        }

        if (user && profileData.id === user.id) {
          router.replace('/profile')
          return
        }

        setProfile(profileData)

        const { data: postsData, error: postsError } = await supabase
          .from('posts')
          .select('id, user_id, content, media_url, media_type, visibility, created_at')
          .eq('user_id', profileData.id)
          .order('created_at', { ascending: false })

        if (!isActive) return

        if (postsError) {
          setError('Ошибка загрузки постов: ' + postsError.message)
        } else {
          setPosts(postsData || [])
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

    fetchUserData()

    return () => {
      isActive = false
    }
  }, [username, router])

  const handleSubscribe = async (authorId) => {
    if (!currentUser) {
      router.replace('/login')
      return
    }

    if (!wallet || Number(wallet.balance) < 50) {
      setError('Недостаточно средств: для подписки нужно 50 TMT')
      return
    }

    const confirmed = window.confirm('Подписаться за 50 TMT?')

    if (!confirmed) return

    setSubscribing(true)
    setError('')

    try {
      const { data, error: rpcError } = await supabase.rpc(
        'subscribe_to_creator',
        {
          p_author_id: authorId,
          p_amount: 50,
          p_reason: 'Подписка',
        }
      )

      if (rpcError) {
        setError('Не удалось оформить подписку: ' + rpcError.message)
        return
      }

      setSubscriptions((previousSubscriptions) => [
        ...previousSubscriptions,
        { following_id: authorId },
      ])

      setWallet((previousWallet) => ({
        ...previousWallet,
        balance: Number(previousWallet.balance) - 50,
      }))

      window.alert('Вы успешно подписались!')
    } catch (unexpectedError) {
      setError(
        'Неожиданная ошибка: ' +
          (unexpectedError?.message || 'Попробуйте позже')
      )
    } finally {
      setSubscribing(false)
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
        Загрузка...
      </div>
    )
  }

  if (!profile) {
    return (
      <div
        style={{
          color: 'var(--text-main)',
          textAlign: 'center',
          marginTop: '20vh',
        }}
      >
        Пользователь не найден
      </div>
    )
  }

  const isSubscribed = subscriptions.some(
    (subscription) => subscription.following_id === profile.id
  )

  const isMe = currentUser?.id === profile.id

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingTop: '50px',
        paddingBottom: '50px',
      }}
    >
      <div style={{ position: 'absolute', top: '20px', left: '20px' }}>
        <Link
          href="/"
          style={{
            color: 'var(--neon-blue)',
            textDecoration: 'none',
          }}
        >
          ← Назад в ленту
        </Link>
      </div>

      <div
        className="pandora-card"
        style={{
          maxWidth: '600px',
          marginBottom: '20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '20px',
          }}
        >
          <div
            style={{
              width: '80px',
              height: '80px',
              borderRadius: '50%',
              background:
                'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '32px',
            }}
          >
            {profile.display_name?.charAt(0).toUpperCase() || '?'}
          </div>

          <div>
            <h2
              style={{
                margin: '0 0 5px 0',
                color: 'var(--text-main)',
              }}
            >
              {profile.display_name}
            </h2>

            <p
              style={{
                margin: 0,
                color: 'var(--text-muted)',
                fontSize: '14px',
              }}
            >
              @{profile.username}
            </p>
          </div>

          {!isMe && (
            <div
              style={{
                display: 'flex',
                gap: '10px',
                marginLeft: 'auto',
              }}
            >
              <button
                onClick={() =>
                  router.push(`/chats?user=${encodeURIComponent(profile.id)}`)
                }
                className="pandora-button"
                style={{
                  width: 'auto',
                  padding: '10px 20px',
                  background: 'rgba(0, 240, 255, 0.2)',
                  color: 'var(--neon-blue)',
                  border: '1px solid var(--neon-blue)',
                  boxShadow: 'none',
                }}
              >
                💬 Написать
              </button>

              <button
                onClick={() => handleSubscribe(profile.id)}
                disabled={subscribing || isSubscribed}
                className="pandora-button"
                style={{
                  width: 'auto',
                  padding: '10px 20px',
                  background: isSubscribed
                    ? 'rgba(0, 240, 255, 0.2)'
                    : 'linear-gradient(90deg, var(--neon-purple) 0%, var(--neon-blue) 100%)',
                }}
              >
                {subscribing
                  ? 'Оформление...'
                  : isSubscribed
                  ? 'Вы подписаны'
                  : 'Подписаться'}
              </button>
            </div>
          )}
        </div>

        {error && (
          <div
            style={{
              marginTop: '20px',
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
      </div>

      <div
        style={{
          width: '100%',
          maxWidth: '600px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
        }}
      >
        <h3
          style={{
            color: 'var(--neon-blue)',
            marginBottom: 0,
          }}
        >
          Посты
        </h3>

        {posts.length === 0 ? (
          <p
            style={{
              color: 'var(--text-muted)',
              textAlign: 'center',
            }}
          >
            У этого пользователя пока нет постов.
          </p>
        ) : (
          posts.map((post) => {
            const canView =
              post.visibility === 'public' || isSubscribed || isMe

            return (
              <Link
                key={post.id}
                href={`/post/${post.id}`}
                style={{
                  textDecoration: 'none',
                }}
              >
                <div
                  className="pandora-card"
                  style={{
                    padding: '20px',
                    cursor: 'pointer',
                    transition: 'transform 0.2s',
                  }}
                  onMouseOver={(event) => {
                    event.currentTarget.style.transform = 'scale(1.02)'
                  }}
                  onMouseOut={(event) => {
                    event.currentTarget.style.transform = 'scale(1)'
                  }}
                >
                  {post.visibility === 'followers' && (
                    <span
                      style={{
                        color: 'var(--neon-purple)',
                        fontSize: '12px',
                        display: 'block',
                        marginBottom: '10px',
                      }}
                    >
                      🔒 Закрытый пост
                    </span>
                  )}

                  <p
                    style={{
                      margin: 0,
                      whiteSpace: 'pre-wrap',
                      lineHeight: 1.5,
                      color: canView
                        ? 'var(--text-main)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {canView
                      ? post.content.length > 150
                        ? post.content.substring(0, 150) + '...'
                        : post.content
                      : 'Нажмите, чтобы открыть (требуется подписка)'}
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
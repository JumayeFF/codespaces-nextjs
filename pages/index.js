
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

export default function Home() {
  const [user, setUser] = useState(null)
  const [posts, setPosts] = useState([])
  const [profiles, setProfiles] = useState({})
  const [likes, setLikes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [likeLoading, setLikeLoading] = useState(null)

  const loadFeed = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      // Получаем текущего пользователя
      const { data: userData } = await supabase.auth.getUser()
      const currentUser = userData?.user || null

      setUser(currentUser)

      // Загружаем публичные публикации
      const { data: postsData, error: postsError } = await supabase
        .from('posts')
        .select('*')
        .eq('visibility', 'public')
        .order('created_at', { ascending: false })
        .limit(50)

      if (postsError) {
        throw postsError
      }

      const loadedPosts = postsData || []
      setPosts(loadedPosts)

      // Получаем ID авторов
      const authorIds = [
        ...new Set(loadedPosts.map(post => post.user_id))
      ]

      if (authorIds.length === 0) {
        setProfiles({})
        setLikes([])
        setLoading(false)
        return
      }

      // Загружаем профили авторов
      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('*')
        .in('id', authorIds)

      if (profilesError) {
        console.error('Ошибка загрузки профилей:', profilesError)
      }

      const profilesMap = {}

      ;(profilesData || []).forEach(profile => {
        profilesMap[profile.id] = profile
      })

      setProfiles(profilesMap)

      // Загружаем лайки публикаций
      const postIds = loadedPosts.map(post => post.id)

      const { data: likesData, error: likesError } = await supabase
        .from('likes')
        .select('*')
        .in('post_id', postIds)

      if (likesError) {
        console.error('Ошибка загрузки лайков:', likesError)
      }

      setLikes(likesData || [])

    } catch (err) {
      console.error('Ошибка загрузки ленты:', err)
      setError(err.message || 'Не удалось загрузить ленту')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadFeed()
  }, [loadFeed])

  // Поставить или убрать лайк
  const handleToggleLike = async (postId) => {
    if (!user) {
      setError('Войдите в аккаунт, чтобы ставить лайки')
      return
    }

    if (likeLoading === postId) return

    setLikeLoading(postId)
    setError('')

    try {
      const existingLike = likes.find(
        like =>
          like.post_id === postId &&
          like.user_id === user.id
      )

      if (existingLike) {
        const { error: deleteError } = await supabase
          .from('likes')
          .delete()
          .match({
            post_id: postId,
            user_id: user.id
          })

        if (deleteError) throw deleteError

        setLikes(prev =>
          prev.filter(like => like.id !== existingLike.id)
        )

      } else {
        const { data, error: insertError } = await supabase
          .from('likes')
          .insert([{
            post_id: postId,
            user_id: user.id
          }])
          .select()
          .single()

        if (insertError) throw insertError

        if (data) {
          setLikes(prev => [...prev, data])
        }
      }

    } catch (err) {
      console.error('Ошибка лайка:', err)
      setError(err.message || 'Не удалось изменить лайк')
    } finally {
      setLikeLoading(null)
    }
  }

  // Форматирование даты
  const formatDate = (date) => {
    return new Date(date).toLocaleString('ru-RU', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        padding: '30px 16px 50px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center'
      }}
    >

      {/* Заголовок ленты */}
      <div
        style={{
          width: '100%',
          maxWidth: '650px',
          marginBottom: '25px'
        }}
      >
        <h1
          style={{
            color: 'var(--neon-blue)',
            fontSize: '28px',
            fontWeight: 800,
            margin: '0 0 8px'
          }}
        >
          Лента
        </h1>

        <p
          style={{
            color: 'var(--text-muted)',
            margin: 0,
            fontSize: '14px'
          }}
        >
          Последние публикации сообщества Neovoid
        </p>
      </div>

      {/* Ошибки */}
      {error && (
        <div
          style={{
            width: '100%',
            maxWidth: '650px',
            padding: '12px 16px',
            marginBottom: '20px',
            borderRadius: '10px',
            color: '#ff7777',
            background: 'rgba(255, 60, 60, 0.1)',
            border: '1px solid rgba(255, 60, 60, 0.3)',
            fontSize: '13px'
          }}
        >
          {error}
        </div>
      )}

      {/* Создание публикации */}
      {user && (
        <div
          className="pandora-card"
          style={{
            maxWidth: '650px',
            marginBottom: '25px',
            padding: '20px'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px'
            }}
          >
            <div>
              <h3
                style={{
                  margin: 0,
                  color: 'var(--text-main)',
                  fontSize: '16px'
                }}
              >
                Что нового?
              </h3>

              <p
                style={{
                  color: 'var(--text-muted)',
                  fontSize: '12px',
                  margin: '5px 0 0'
                }}
              >
                Поделитесь с сообществом
              </p>
            </div>

            <Link
              href="/profile"
              style={{
                color: 'var(--neon-blue)',
                textDecoration: 'none',
                fontSize: '13px',
                fontWeight: 600
              }}
            >
              Мой профиль →
            </Link>
          </div>

          <p
            style={{
              fontSize: '12px',
              color: 'var(--text-muted)',
              marginBottom: 0
            }}
          >
            Создать публикацию можно в своём профиле.
          </p>
        </div>
      )}

      {/* Для гостей */}
      {!user && !loading && (
        <div
          className="pandora-card"
          style={{
            maxWidth: '650px',
            marginBottom: '25px',
            padding: '20px'
          }}
        >
          <h3 style={{ marginTop: 0 }}>
            Присоединяйтесь к Neovoid
          </h3>

          <p style={{ color: 'var(--text-muted)' }}>
            Войдите, чтобы ставить лайки и публиковать записи.
          </p>

          <Link
            href="/login"
            className="pandora-button"
            style={{
              display: 'block',
              textAlign: 'center',
              textDecoration: 'none',
              boxSizing: 'border-box'
            }}
          >
            Войти
          </Link>
        </div>
      )}

      {/* Загрузка */}
      {loading && (
        <div
          style={{
            padding: '50px 20px',
            color: 'var(--neon-blue)',
            textAlign: 'center'
          }}
        >
          Загрузка публикаций...
        </div>
      )}

      {/* Пустая лента */}
      {!loading && posts.length === 0 && !error && (
        <div
          className="pandora-card"
          style={{
            maxWidth: '650px',
            textAlign: 'center',
            padding: '35px 20px'
          }}
        >
          <div style={{ fontSize: '35px', marginBottom: '15px' }}>
            🌌
          </div>

          <h3 style={{ color: 'var(--neon-blue)' }}>
            Пока здесь тихо
          </h3>

          <p
            style={{
              color: 'var(--text-muted)',
              fontSize: '14px'
            }}
          >
            Публичных публикаций пока нет.
          </p>

          {user && (
            <Link
              href="/profile"
              className="pandora-link"
            >
              Создать первую публикацию
            </Link>
          )}
        </div>
      )}

      {/* Публикации */}
      <div
        style={{
          width: '100%',
          maxWidth: '650px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px'
        }}
      >
        {!loading && posts.map(post => {
          const author = profiles[post.user_id]

          const postLikes = likes.filter(
            like => like.post_id === post.id
          )

          const isLiked = postLikes.some(
            like => like.user_id === user?.id
          )

          return (
            <article
              key={post.id}
              className="pandora-card"
              style={{
                maxWidth: '650px',
                padding: '20px'
              }}
            >

              {/* Автор */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  marginBottom: '18px'
                }}
              >
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    flexShrink: 0,
                    borderRadius: '50%',
                    background:
                      'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    fontSize: '19px',
                    color: '#fff',
                    fontWeight: 700
                  }}
                >
                  {author?.avatar_url ? (
                    <img
                      src={author.avatar_url}
                      alt=""
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover'
                      }}
                    />
                  ) : (
                    author?.display_name?.charAt(0).toUpperCase() || '?'
                  )}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <Link
                    href={
                      author?.username
                        ? `/user/${encodeURIComponent(author.username)}`
                        : '/profile'
                    }
                    style={{
                      color: 'var(--neon-blue)',
                      textDecoration: 'none',
                      fontWeight: 700,
                      fontSize: '14px'
                    }}
                  >
                    {author?.display_name || 'Пользователь'}
                  </Link>

                  <p
                    style={{
                      margin: '4px 0 0',
                      color: 'var(--text-muted)',
                      fontSize: '11px'
                    }}
                  >
                    @{author?.username || 'user'}
                  </p>
                </div>

                <span
                  style={{
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                    textAlign: 'right'
                  }}
                >
                  {formatDate(post.created_at)}
                </span>
              </div>

              {/* Текст публикации */}
              <Link
                href={`/post/${post.id}`}
                style={{
                  color: 'inherit',
                  textDecoration: 'none'
                }}
              >
                <p
                  style={{
                    margin: '0 0 20px',
                    color: 'var(--text-main)',
                    fontSize: '14px',
                    lineHeight: 1.7,
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere'
                  }}
                >
                  {post.content}
                </p>
              </Link>

              {/* Действия */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderTop: '1px solid var(--border-glow)',
                  paddingTop: '14px'
                }}
              >
                <button
                  onClick={() => handleToggleLike(post.id)}
                  disabled={!user || likeLoading === post.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 14px',
                    borderRadius: '20px',
                    border: '1px solid var(--border-glow)',
                    background: isLiked
                      ? 'rgba(255, 60, 100, 0.15)'
                      : 'transparent',
                    color: isLiked ? '#ff6688' : 'var(--text-muted)',
                    cursor: user ? 'pointer' : 'not-allowed',
                    opacity: !user ? 0.6 : 1,
                    fontSize: '14px'
                  }}
                >
                  {isLiked ? '❤️' : '🤍'}

                  {postLikes.length}
                </button>

                <Link
                  href={`/post/${post.id}`}
                  style={{
                    color: 'var(--neon-blue)',
                    textDecoration: 'none',
                    fontSize: '13px',
                    fontWeight: 600
                  }}
                >
                  Открыть →
                </Link>
              </div>
            </article>
          )
        })}
      </div>

      {/* Обновить ленту */}
      {!loading && (
        <button
          onClick={loadFeed}
          className="pandora-button"
          style={{
            maxWidth: '200px',
            marginTop: '25px'
          }}
        >
          Обновить ленту
        </button>
      )}

    </main>
  )
}

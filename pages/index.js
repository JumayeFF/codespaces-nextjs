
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
      // Получаем сессию. Гость — допустимое состояние.
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession()

      if (sessionError) throw sessionError

      const currentUser = sessionData?.session?.user || null
      setUser(currentUser)

      // Загружаем публичные публикации.
      const { data: postsData, error: postsError } = await supabase
        .from('posts')
        .select('*')
        .eq('visibility', 'public')
        .order('created_at', { ascending: false })
        .limit(50)

      if (postsError) throw postsError

      const loadedPosts = postsData || []
      setPosts(loadedPosts)

      const authorIds = [
        ...new Set(loadedPosts.map(post => post.user_id))
      ]

      if (authorIds.length === 0) {
        setProfiles({})
        setLikes([])
        return
      }

      // Загружаем профили.
      const { data: profilesData, error: profilesError } =
        await supabase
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

      // Загружаем лайки.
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

    // Обновляем состояние при входе и выходе.
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [loadFeed])

  // Лайки.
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
    <main className="home-page">
      <div className="home-container">

        <header className="home-heading">
          <div>
            <span className="home-eyebrow">
              NEOVOID COMMUNITY
            </span>

            <h1>Главная</h1>

            <p>
              Открывайте авторов, следите за проектами
              и находите интересный контент.
            </p>
          </div>

          <div className="home-heading-decoration">
            <span />
            <span />
            <span />
          </div>
        </header>

        {error && (
          <div className="home-error">
            {error}
          </div>
        )}

        {user && (
          <section className="home-create glass-panel">
            <div className="home-create-icon">+</div>

            <div className="home-create-content">
              <h3>Создайте публикацию</h3>
              <p>
                Поделитесь новостями со своей аудиторией.
              </p>
            </div>

            <Link href="/profile" className="glass-button">
              Написать <span>→</span>
            </Link>
          </section>
        )}

        {!user && !loading && (
          <section className="home-guest glass-panel">
            <div className="home-guest-decoration">N</div>

            <div>
              <h2>Ваше пространство начинается здесь</h2>

              <p>
                Подписывайтесь на авторов, открывайте
                эксклюзивные публикации и поддерживайте
                понравившиеся проекты.
              </p>

              <div className="home-guest-actions">
                <Link href="/register" className="glass-button primary">
                  Создать аккаунт
                </Link>

                <Link href="/login" className="glass-text-link">
                  Уже есть аккаунт?
                </Link>
              </div>
            </div>
          </section>
        )}

        <div className="feed-heading">
          <div>
            <span className="home-eyebrow">DISCOVER</span>
            <h2>Последние публикации</h2>
          </div>

          {!loading && (
            <button
              className="feed-refresh"
              onClick={loadFeed}
            >
              <span>↻</span>
              Обновить
            </button>
          )}
        </div>

        {loading && (
          <div className="feed-loading glass-panel">
            <div className="loading-spinner" />
            <p>Загружаем публикации...</p>
          </div>
        )}

        {!loading && posts.length === 0 && !error && (
          <div className="feed-empty glass-panel">
            <div className="empty-orbit">
              <span>✦</span>
            </div>

            <h3>Пока здесь тихо</h3>

            <p>
              Публикаций пока нет. Возможно,
              именно ваша станет первой.
            </p>

            {user && (
              <Link href="/profile" className="glass-button primary">
                Создать публикацию
              </Link>
            )}
          </div>
        )}

        <div className="feed-list">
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
                className="feed-post glass-panel"
              >
                <div className="post-author">
                  <Link
                    href={
                      author?.username
                        ? `/user/${encodeURIComponent(author.username)}`
                        : '/profile'
                    }
                    className="post-avatar"
                  >
                    {author?.avatar_url ? (
                      <img src={author.avatar_url} alt="" />
                    ) : (
                      author?.display_name?.charAt(0).toUpperCase() || '?'
                    )}
                  </Link>

                  <div className="post-author-info">
                    <Link
                      href={
                        author?.username
                          ? `/user/${encodeURIComponent(author.username)}`
                          : '/profile'
                      }
                      className="post-author-name"
                    >
                      {author?.display_name || 'Пользователь'}
                    </Link>

                    <span className="post-author-username">
                      @{author?.username || 'user'}
                    </span>
                  </div>

                  <time className="post-date">
                    {formatDate(post.created_at)}
                  </time>
                </div>

                <Link
                  href={`/post/${post.id}`}
                  className="post-content-link"
                >
                  <div className="post-content">
                    {post.content}
                  </div>
                </Link>

                {post.media_url && (
                  <Link
                    href={`/post/${post.id}`}
                    className="post-media"
                  >
                    {post.media_type === 'video' ? (
                      <video
                        src={post.media_url}
                        controls
                        preload="metadata"
                      />
                    ) : (
                      <img
                        src={post.media_url}
                        alt="Медиа публикации"
                        loading="lazy"
                      />
                    )}
                  </Link>
                )}

                <div className="post-footer">
                  <button
                    onClick={() => handleToggleLike(post.id)}
                    disabled={!user || likeLoading === post.id}
                    className={`post-like ${isLiked ? 'liked' : ''}`}
                  >
                    <span>{isLiked ? '♥' : '♡'}</span>
                    {postLikes.length}
                  </button>

                  <Link
                    href={`/post/${post.id}`}
                    className="post-open"
                  >
                    Открыть публикацию <span>→</span>
                  </Link>
                </div>
              </article>
            )
          })}
        </div>

        {!loading && posts.length > 0 && (
          <div className="feed-end">
            <span />
            Вы посмотрели последние публикации
            <span />
          </div>
        )}

      </div>
    </main>
  )
}

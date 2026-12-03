
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

export default function Subscriptions() {
  const [user, setUser] = useState(null)
  const [posts, setPosts] = useState([])
  const [profiles, setProfiles] = useState({})
  const [following, setFollowing] = useState([])
  const [likes, setLikes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [likeLoading, setLikeLoading] = useState(null)

  const loadFeed = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession()

      if (sessionError) throw sessionError

      const currentUser = sessionData?.session?.user || null
      setUser(currentUser)

      if (!currentUser) {
        setFollowing([])
        setPosts([])
        setProfiles({})
        setLikes([])
        return
      }

      // Загружаем подписки пользователя.
      const { data: subscriptionsData, error: subscriptionsError } =
        await supabase
          .from('subscriptions')
          .select('following_id, created_at')
          .eq('follower_id', currentUser.id)
          .order('created_at', { ascending: false })

      if (subscriptionsError) throw subscriptionsError

      const subscriptionRows = subscriptionsData || []
      const followingIds = subscriptionRows.map(
        item => item.following_id
      )

      if (followingIds.length === 0) {
        setFollowing([])
        setPosts([])
        setProfiles({})
        setLikes([])
        return
      }

      // Загружаем профили авторов.
      const { data: profilesData, error: profilesError } =
        await supabase
          .from('profiles')
          .select('*')
          .in('id', followingIds)

      if (profilesError) throw profilesError

      const profilesMap = {}

      ;(profilesData || []).forEach(profile => {
        profilesMap[profile.id] = profile
      })

      setProfiles(profilesMap)

      // Сохраняем порядок авторов по дате подписки.
      const orderedFollowing = subscriptionRows
        .map(item => profilesMap[item.following_id])
        .filter(Boolean)

      setFollowing(orderedFollowing)

      // Загружаем публикации авторов.
      // Платный контент пока не показываем.
      const { data: postsData, error: postsError } = await supabase
        .from('posts')
        .select('*')
        .in('user_id', followingIds)
        .in('visibility', ['public', 'followers'])
        .eq('access_type', 'free')
        .order('created_at', { ascending: false })
        .limit(50)

      if (postsError) throw postsError

      const loadedPosts = postsData || []
      setPosts(loadedPosts)

      if (loadedPosts.length === 0) {
        setLikes([])
        return
      }

      // Загружаем лайки публикаций.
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
      console.error('Ошибка загрузки подписок:', err)
      setError(err.message || 'Не удалось загрузить публикации')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadFeed()

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null)

      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        setTimeout(() => loadFeed(), 0)
      }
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
          prev.filter(
            like =>
              !(
                like.post_id === postId &&
                like.user_id === user.id
              )
          )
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

  const getProfileLink = (profile) => {
    return profile?.username
      ? `/user/${encodeURIComponent(profile.username)}`
      : '/profile'
  }

  return (
    <main className="home-page subscriptions-page">
      <div className="home-container subscriptions-container">

        {/* Заголовок */}

        <header className="home-heading">
          <div>
            <span className="home-eyebrow">
              NEOVOID COMMUNITY
            </span>

            <h1>Подписки</h1>

            <p>
              Публикации авторов, за которыми вы следите.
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

        {!user && !loading && (
          <section className="feed-empty glass-panel">
            <div className="empty-orbit">
              <span>✦</span>
            </div>

            <h3>Войдите в аккаунт</h3>

            <p>
              Чтобы просматривать публикации авторов,
              на которых вы подписаны, необходимо войти.
            </p>

            <Link href="/login" className="glass-button primary">
              Войти в аккаунт
            </Link>
          </section>
        )}

        {user && (
          <div className="subscriptions-layout">

            {/* Левая колонка — лента */}

            <section className="subscriptions-feed">

              <div className="feed-heading">
                <div>
                  <span className="home-eyebrow">YOUR FEED</span>
                  <h2>Публикации</h2>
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

              {!loading && posts.length === 0 && (
                <div className="feed-empty glass-panel">
                  <div className="empty-orbit">
                    <span>✦</span>
                  </div>

                  <h3>
                    {following.length === 0
                      ? 'У вас пока нет подписок'
                      : 'Публикаций пока нет'}
                  </h3>

                  <p>
                    {following.length === 0
                      ? 'Найдите интересных авторов и подпишитесь на них, чтобы видеть их публикации здесь.'
                      : 'Авторы, на которых вы подписаны, пока ничего не опубликовали.'}
                  </p>

                  <Link href="/" className="glass-button primary">
                    На главную
                  </Link>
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
                          href={getProfileLink(author)}
                          className="post-avatar"
                        >
                          {author?.avatar_url ? (
                            <img
                              src={author.avatar_url}
                              alt=""
                            />
                          ) : (
                            author?.display_name?.charAt(0).toUpperCase() || '?'
                          )}
                        </Link>

                        <div className="post-author-info">
                          <Link
                            href={getProfileLink(author)}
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
                          disabled={
                            !user || likeLoading === post.id
                          }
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
            </section>

            {/* Правая колонка — авторы */}

            <aside className="subscriptions-sidebar">

              <div className="subscriptions-sidebar-heading">
                <div>
                  <span className="home-eyebrow">YOUR NETWORK</span>
                  <h2>Вы подписаны</h2>
                </div>

                <span className="subscriptions-count">
                  {following.length}
                </span>
              </div>

              {loading && (
                <div className="subscriptions-following-loading">
                  <div className="loading-spinner" />
                </div>
              )}

              {!loading && following.length === 0 && (
                <div className="subscriptions-following-empty">
                  <span>✦</span>
                  <p>Здесь появятся авторы, на которых вы подпишетесь.</p>
                  <Link href="/" className="glass-text-link">
                    Найти авторов →
                  </Link>
                </div>
              )}

              {!loading && following.length > 0 && (
                <div className="subscriptions-following-list">
                  {following.map(profile => (
                    <Link
                      href={getProfileLink(profile)}
                      key={profile.id}
                      className="subscription-author"
                    >
                      <div className="subscription-author-avatar">
                        {profile.avatar_url ? (
                          <img
                            src={profile.avatar_url}
                            alt=""
                          />
                        ) : (
                          profile.display_name?.charAt(0).toUpperCase() || '?'
                        )}
                      </div>

                      <div className="subscription-author-info">
                        <span className="subscription-author-name">
                          {profile.display_name || 'Пользователь'}
                        </span>

                        <span className="subscription-author-username">
                          @{profile.username || 'user'}
                        </span>
                      </div>

                      <span className="subscription-author-arrow">
                        →
                      </span>
                    </Link>
                  ))}
                </div>
              )}

            </aside>
          </div>
        )}
      </div>
    </main>
  )
}

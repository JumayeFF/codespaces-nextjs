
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

  // =========================================
  // ЗАГРУЗКА ЛЕНТЫ
  // =========================================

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

      // Загружаем авторов, на которых подписан пользователь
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

      // Загружаем профили авторов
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

      // Сохраняем порядок авторов
      const orderedFollowing = subscriptionRows
        .map(item => profilesMap[item.following_id])
        .filter(Boolean)

      setFollowing(orderedFollowing)

      // Загружаем публикации через безопасную RPC
      const { data: postsData, error: postsError } =
        await supabase.rpc(
          'get_subscriptions_feed_cards',
          {
            p_author_ids: followingIds
          }
        )

      if (postsError) throw postsError

      const checkedPosts = (postsData || []).map(post => ({
        ...post,
        id: post.post_id,
        canView: post.can_view,
        requiredTierNames: post.required_tier_names || []
      }))

      setPosts(checkedPosts)

      // Загружаем лайки
      if (checkedPosts.length === 0) {
        setLikes([])
        return
      }

      const postIds = checkedPosts.map(post => post.id)

      const { data: likesData, error: likesError } =
        await supabase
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

  // =========================================
  // АВТОРИЗАЦИЯ
  // =========================================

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

  // =========================================
  // ЛАЙКИ
  // =========================================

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

  // =========================================
  // ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
  // =========================================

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

  // =========================================
  // RENDER
  // =========================================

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

        {/* Ошибки */}
        {error && (
          <div className="home-error">
            {error}
          </div>
        )}

        {/* Неавторизованный пользователь */}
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

            {/* =================================
                ЛЕНТА ПУБЛИКАЦИЙ
            ================================= */}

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

              {/* Загрузка */}
              {loading && (
                <div className="feed-loading glass-panel">
                  <div className="loading-spinner" />
                  <p>Загружаем публикации...</p>
                </div>
              )}

              {/* Пустая лента */}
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

              {/* Список публикаций */}
              <div className="feed-list">

                {!loading && posts.map(post => {
                  const author = profiles[post.user_id]

                  const postLikes = likes.filter(
                    like => like.post_id === post.id
                  )

                  const isLiked = postLikes.some(
                    like => like.user_id === user?.id
                  )

                  const isLocked = !post.canView

                  return (
                    <article
                      key={post.id}
                      className={`feed-post glass-panel ${
                        isLocked ? 'locked-feed-post' : ''
                      }`}
                    >

                      {/* Автор */}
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

                      {/* =================================
                          ЗАКРЫТАЯ ПУБЛИКАЦИЯ
                      ================================= */}

                      {isLocked ? (
                        <div className="locked-post-placeholder">

                          {/* Размытый фон */}
                          <div className="locked-post-background">
                            <span className="blur-orb blur-orb-one" />
                            <span className="blur-orb blur-orb-two" />
                          </div>

                          {/* Название тарифа */}
                          <div className="post-tier-label">
                            <span>◆</span>

                            {post.requiredTierNames?.length
                              ? post.requiredTierNames.join(' / ')
                              : 'premium'}
                          </div>

                          {/* Центральный блок */}
                          <div className="post-lock-overlay">
                            <div className="post-lock-content">

                              <div className="post-lock-icon">
                                ◆
                              </div>

                              <h3>
                                Эксклюзивная публикация
                              </h3>

                              <p>
                                Подпишитесь на тариф
                                {post.requiredTierNames?.length
                                  ? ` «${post.requiredTierNames.join(' / ')}»`
                                  : ' автора'},
                                чтобы открыть полный доступ.
                              </p>

                              <Link
                                href={getProfileLink(author)}
                                className="post-subscribe-button"
                              >
                                Посмотреть тарифы
                                <span>→</span>
                              </Link>

                            </div>
                          </div>

                        </div>
                      ) : (

                        /* =================================
                           ОТКРЫТАЯ ПУБЛИКАЦИЯ
                        ================================= */

                        <div className="post-locked-content">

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
                              aria-label="Открыть медиа публикации"
                            >
                              {post.media_type === 'video' ? (
                                <video
                                  src={post.media_url}
                                  preload="metadata"
                                  muted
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

                        </div>
                      )}

                      {/* =================================
                          НИЖНЯЯ ПАНЕЛЬ
                      ================================= */}

                      <div className="post-footer">

                        <button
                          onClick={() => handleToggleLike(post.id)}
                          disabled={
                            !user ||
                            likeLoading === post.id ||
                            isLocked
                          }
                          className={`post-like ${isLiked ? 'liked' : ''}`}
                        >
                          <span>{isLiked ? '♥' : '♡'}</span>
                          {postLikes.length}
                        </button>

                        {!isLocked && (
                          <Link
                            href={`/post/${post.id}`}
                            className="post-open"
                          >
                            Открыть публикацию <span>→</span>
                          </Link>
                        )}

                      </div>

                    </article>
                  )
                })}

              </div>

              {/* Конец ленты */}
              {!loading && posts.length > 0 && (
                <div className="feed-end">
                  <span />
                  Вы посмотрели последние публикации
                  <span />
                </div>
              )}

            </section>

            {/* =================================
                БОКОВАЯ ПАНЕЛЬ
            ================================= */}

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

              {/* Загрузка авторов */}
              {loading && (
                <div className="subscriptions-following-loading">
                  <div className="loading-spinner" />
                </div>
              )}

              {/* Нет подписок */}
              {!loading && following.length === 0 && (
                <div className="subscriptions-following-empty">
                  <span>✦</span>

                  <p>
                    Здесь появятся авторы, на которых вы подпишетесь.
                  </p>

                  <Link href="/" className="glass-text-link">
                    Найти авторов →
                  </Link>
                </div>
              )}

              {/* Список авторов */}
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

      {/* =========================================
          CSS ЗАКРЫТЫХ ПУБЛИКАЦИЙ
      ========================================= */}

      <style jsx>{`

        .locked-feed-post {
          position: relative;
          overflow: hidden;
        }

        /* Основная тёмная область */

        .locked-post-placeholder {
          position: relative;
          min-height: 260px;
          overflow: hidden;
          isolation: isolate;
          border-radius: 13px;
          background: #0b0d17;
        }

        /* Размытый фон */

        .locked-post-background {
          position: absolute;
          inset: -35px;
          overflow: hidden;

          background:
            radial-gradient(
              ellipse at 25% 35%,
              rgba(113, 72, 190, 0.13),
              transparent 42%
            ),
            radial-gradient(
              ellipse at 75% 65%,
              rgba(35, 115, 145, 0.11),
              transparent 45%
            ),
            #0b0d17;

          filter: blur(28px);
          transform: scale(1.1);
        }

        .blur-orb {
          position: absolute;
          display: block;
          border-radius: 50%;
          filter: blur(55px);
        }

        .blur-orb-one {
          width: 190px;
          height: 190px;
          top: 10%;
          left: 15%;
          background: rgba(130, 75, 220, 0.12);
        }

        .blur-orb-two {
          width: 200px;
          height: 200px;
          right: 12%;
          bottom: -30%;
          background: rgba(0, 170, 210, 0.10);
        }

        /* Метка тарифа */

        .post-tier-label {
          position: absolute;
          top: 15px;
          right: 15px;
          z-index: 3;

          display: inline-flex;
          align-items: center;
          gap: 8px;

          max-width: calc(100% - 30px);
          padding: 9px 13px;

          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;

          border: 1px solid rgba(180, 145, 255, 0.25);
          border-radius: 11px;

          background: rgba(15, 14, 28, 0.85);
          color: #f3efff;

          font-size: 12px;
          font-weight: 700;

          backdrop-filter: blur(12px);
        }

        .post-tier-label span {
          color: #b99aff;
          font-size: 11px;
        }

        /* Центральная область */

        .post-lock-overlay {
          position: absolute;
          inset: 0;
          z-index: 2;

          display: flex;
          align-items: center;
          justify-content: center;

          padding: 55px 20px 25px;
          background: rgba(5, 7, 15, 0.18);
        }

        /* Контент */

        .post-lock-content {
          width: 100%;
          max-width: 430px;
          text-align: center;
        }

        /* Иконка */

        .post-lock-icon {
          width: 48px;
          height: 30px;
          margin: 0 auto 15px;

          display: flex;
          align-items: center;
          justify-content: center;

          border: 1px solid rgba(174, 135, 255, 0.35);
          border-radius: 50%;

          background: rgba(139, 92, 246, 0.13);
          color: #c3a5ff;

          font-size: 13px;
        }

        /* Заголовок */

        .post-lock-content h3 {
          margin: 0 0 13px;
          color: #fff;
          font-size: 18px;
          font-weight: 800;
        }

        /* Описание */

        .post-lock-content p {
          margin: 0 auto 19px;
          max-width: 390px;

          color: rgba(255, 255, 255, 0.78);
          font-size: 13px;
          line-height: 1.6;
        }

        /* Фиолетовая кнопка */

        .post-subscribe-button {
          min-height: 43px;

          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 11px;

          padding: 11px 19px;

          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 11px;

          background: linear-gradient(
            100deg,
            #8955d8,
            #9c68e9
          );

          color: #fff;
          text-decoration: none;

          font-size: 13px;
          font-weight: 700;

          box-shadow: 0 5px 20px rgba(125, 75, 210, 0.17);

          transition:
            transform 0.2s ease,
            filter 0.2s ease;
        }

        .post-subscribe-button:hover {
          transform: translateY(-2px);
          filter: brightness(1.12);
        }

        .post-subscribe-button span {
          font-size: 17px;
        }

        /* Мобильная версия */

        @media (max-width: 600px) {

          .locked-post-placeholder {
            min-height: 230px;
          }

          .post-tier-label {
            top: 12px;
            right: 12px;
            padding: 7px 10px;
            font-size: 10px;
          }

          .post-lock-overlay {
            padding: 50px 13px 15px;
          }

          .post-lock-content h3 {
            font-size: 16px;
          }

          .post-lock-content p {
            font-size: 11px;
            margin-bottom: 15px;
          }

          .post-subscribe-button {
            min-height: 40px;
            padding: 10px 15px;
            font-size: 12px;
          }

        }

      `}</style>

    </main>
  )
}

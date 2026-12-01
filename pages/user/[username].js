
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
        setLoading(true)
        setError('')

        const { data: userData, error: userError } =
          await supabase.auth.getUser()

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

        const { data: profileData, error: profileError } =
          await supabase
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

        const { data: postsData, error: postsError } =
          await supabase
            .from('posts')
            .select(
              'id, user_id, content, media_url, media_type, visibility, created_at'
            )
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

  // Подписка на пользователя
  const handleSubscribe = async (authorId) => {
    if (!currentUser) {
      router.push('/login')
      return
    }

    if (!wallet || Number(wallet.balance) < 50) {
      setError('Недостаточно средств: для подписки нужно 50 TMT')
      return
    }

    const confirmed = window.confirm(
      'Подписаться за 50 TMT?'
    )

    if (!confirmed) return

    setSubscribing(true)
    setError('')

    try {
      const { error: rpcError } = await supabase.rpc(
        'subscribe_to_creator',
        {
          p_author_id: authorId,
          p_amount: 50,
          p_reason: 'Подписка',
        }
      )

      if (rpcError) {
        setError(
          'Не удалось оформить подписку: ' + rpcError.message
        )
        return
      }

      setSubscriptions((previous) => [
        ...previous,
        { following_id: authorId },
      ])

      setWallet((previous) => ({
        ...previous,
        balance: Number(previous.balance) - 50,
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

  // Загрузка
  if (loading) {
    return (
      <div className="user-page-loading">
        <div className="loading-spinner" />
        <p>Загрузка профиля...</p>

        <style jsx>{`
          .user-page-loading {
            min-height: 60vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            color: var(--neon-blue);
          }

          .loading-spinner {
            width: 35px;
            height: 35px;
            border: 3px solid rgba(0, 240, 255, 0.15);
            border-top-color: var(--neon-blue);
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
          }

          @keyframes spin {
            to {
              transform: rotate(360deg);
            }
          }
        `}</style>
      </div>
    )
  }

  // Пользователь не найден
  if (!profile) {
    return (
      <div className="user-not-found">
        <div style={{ fontSize: '45px' }}>🌌</div>

        <h2>Пользователь не найден</h2>

        <p>Возможно, этот профиль больше не существует.</p>

        <Link href="/">
          Вернуться в ленту
        </Link>

        <style jsx>{`
          .user-not-found {
            min-height: 60vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 20px;
            text-align: center;
            color: var(--text-main);
          }

          .user-not-found p {
            color: var(--text-muted);
          }

          .user-not-found a {
            color: var(--neon-blue);
            text-decoration: none;
            margin-top: 15px;
          }
        `}</style>
      </div>
    )
  }

  const isSubscribed = subscriptions.some(
    (subscription) => subscription.following_id === profile.id
  )

  const isMe = currentUser?.id === profile.id

  return (
    <main className="user-page">

      {/* Кнопка назад */}
      <div className="user-back">
        <Link href="/">
          <span>←</span> Назад в ленту
        </Link>
      </div>

      {/* Ошибка */}
      {error && (
        <div className="user-error">
          {error}
          <button onClick={() => setError('')}>×</button>
        </div>
      )}

      {/* Карточка профиля */}
      <section className="user-profile-card">

        <div className="user-profile-main">

          {/* Аватар */}
          <div className="user-avatar">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.display_name || 'Аватар'}
              />
            ) : (
              profile.display_name?.charAt(0).toUpperCase() || '?'
            )}
          </div>

          {/* Информация */}
          <div className="user-info">
            <h1>
              {profile.display_name || 'Пользователь'}
            </h1>

            <p>
              @{profile.username}
            </p>
          </div>

        </div>

        {/* Кнопки действий */}
        {!isMe && (
          <div className="user-actions">

            <button
              onClick={() =>
                router.push(
                  `/chats?user=${encodeURIComponent(profile.id)}`
                )
              }
              className="user-message-button"
            >
              <span>💬</span>
              Написать
            </button>

            <button
              onClick={() => handleSubscribe(profile.id)}
              disabled={subscribing || isSubscribed}
              className={`user-subscribe-button ${
                isSubscribed ? 'subscribed' : ''
              }`}
            >
              {subscribing
                ? 'Оформление...'
                : isSubscribed
                ? '✓ Вы подписаны'
                : 'Подписаться · 50 TMT'}
            </button>

          </div>
        )}

        {isSubscribed && (
          <div className="subscription-status">
            Вы подписаны на этого автора
          </div>
        )}

      </section>

      {/* Публикации */}
      <section className="user-posts-section">

        <div className="user-posts-heading">
          <div>
            <h2>Публикации</h2>
            <p>Записи пользователя @{profile.username}</p>
          </div>

          <span className="posts-count">
            {posts.length}
          </span>
        </div>

        {posts.length === 0 ? (
          <div className="user-empty-posts">
            <div className="empty-icon">✦</div>

            <h3>Пока здесь тихо</h3>

            <p>
              У этого пользователя пока нет публикаций.
            </p>
          </div>
        ) : (

          <div className="user-posts-list">

            {posts.map((post) => {

              const canView =
                post.visibility === 'public' ||
                isSubscribed ||
                isMe

              return (
                <Link
                  key={post.id}
                  href={`/post/${post.id}`}
                  className="user-post-link"
                >

                  <article className="user-post-card">

                    <div className="user-post-top">

                      <div className="post-author-avatar">
                        {profile.avatar_url ? (
                          <img
                            src={profile.avatar_url}
                            alt=""
                          />
                        ) : (
                          profile.display_name?.charAt(0).toUpperCase() || '?'
                        )}
                      </div>

                      <div className="post-author-info">
                        <strong>
                          {profile.display_name}
                        </strong>

                        <span>
                          @{profile.username}
                        </span>
                      </div>

                      <time>
                        {new Date(post.created_at).toLocaleDateString(
                          'ru-RU',
                          {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          }
                        )}
                      </time>

                    </div>

                    {post.visibility === 'followers' && (
                      <div className="private-label">
                        🔒 Публикация для подписчиков
                      </div>
                    )}

                    <div className="post-content">

                      {canView ? (
                        <>
                          {post.content?.length > 250
                            ? post.content.substring(0, 250) + '...'
                            : post.content}
                        </>
                      ) : (
                        <div className="locked-post">
                          <span>🔒</span>

                          <div>
                            <strong>Закрытая публикация</strong>

                            <p>
                              Подпишитесь на автора, чтобы увидеть содержимое.
                            </p>
                          </div>
                        </div>
                      )}

                    </div>

                    {canView && post.media_url && (
                      <div className="post-media">
                        {post.media_type === 'video' ? (
                          <video
                            src={post.media_url}
                            controls
                            playsInline
                          />
                        ) : (
                          <img
                            src={post.media_url}
                            alt="Публикация"
                          />
                        )}
                      </div>
                    )}

                    <div className="post-footer">
                      <span>Открыть публикацию →</span>
                    </div>

                  </article>

                </Link>
              )
            })}

          </div>
        )}

      </section>

      {/* Локальные стили страницы */}
      <style jsx>{`

        .user-page {
          width: 100%;
          max-width: 760px;
          margin: 0 auto;
          padding: 35px 20px 60px;
          min-height: 100vh;
          box-sizing: border-box;
        }

        /* Назад */

        .user-back {
          margin-bottom: 20px;
        }

        .user-back a {
          color: var(--text-muted);
          text-decoration: none;
          font-size: 13px;
          font-weight: 600;
          transition: color 0.2s;
        }

        .user-back a:hover {
          color: var(--neon-blue);
        }

        .user-back span {
          color: var(--neon-blue);
          margin-right: 5px;
        }

        /* Ошибка */

        .user-error {
          padding: 13px 15px;
          margin-bottom: 18px;
          border-radius: 12px;
          background: rgba(255, 77, 77, 0.1);
          border: 1px solid rgba(255, 77, 77, 0.4);
          color: #ff7777;
          font-size: 13px;
          display: flex;
          justify-content: space-between;
          gap: 10px;
        }

        .user-error button {
          background: none;
          border: none;
          color: #ff7777;
          font-size: 20px;
          cursor: pointer;
        }

        /* Профиль */

        .user-profile-card {
          width: 100%;
          padding: 25px;
          margin-bottom: 35px;
          background: var(--bg-card);
          border: 1px solid var(--border-glow);
          border-radius: 20px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
          box-sizing: border-box;
        }

        .user-profile-main {
          display: flex;
          align-items: center;
          gap: 18px;
          min-width: 0;
        }

        .user-avatar {
          width: 82px;
          height: 82px;
          flex: 0 0 82px;
          border-radius: 50%;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(
            45deg,
            var(--neon-blue),
            var(--neon-purple)
          );
          color: white;
          font-size: 32px;
          font-weight: 800;
          box-shadow: 0 0 20px rgba(0, 240, 255, 0.2);
        }

        .user-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .user-info {
          flex: 1;
          min-width: 0;
        }

        .user-info h1 {
          color: var(--text-main);
          font-size: 23px;
          font-weight: 800;
          margin: 0 0 7px;
          overflow-wrap: anywhere;
        }

        .user-info p {
          color: var(--text-muted);
          font-size: 14px;
          margin: 0;
          overflow-wrap: anywhere;
        }

        /* Действия */

        .user-actions {
          display: flex;
          gap: 12px;
          margin-top: 22px;
          width: 100%;
        }

        .user-actions button {
          flex: 1;
          min-width: 0;
          min-height: 46px;
          padding: 11px 15px;
          border-radius: 11px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: 0.2s;
        }

        .user-message-button {
          background: rgba(0, 240, 255, 0.1);
          border: 1px solid var(--neon-blue);
          color: var(--neon-blue);
        }

        .user-message-button:hover {
          background: rgba(0, 240, 255, 0.2);
        }

        .user-subscribe-button {
          background: linear-gradient(
            90deg,
            var(--neon-purple),
            var(--neon-blue)
          );
          border: none;
          color: white;
        }

        .user-subscribe-button.subscribed {
          background: rgba(0, 240, 255, 0.12);
          border: 1px solid var(--neon-blue);
          color: var(--neon-blue);
        }

        .user-actions button:disabled {
          cursor: default;
          opacity: 0.8;
        }

        .subscription-status {
          color: var(--neon-blue);
          font-size: 12px;
          margin-top: 15px;
          text-align: center;
        }

        /* Заголовок публикаций */

        .user-posts-section {
          width: 100%;
        }

        .user-posts-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
        }

        .user-posts-heading h2 {
          color: var(--neon-blue);
          font-size: 21px;
          margin: 0;
          font-weight: 800;
        }

        .user-posts-heading p {
          color: var(--text-muted);
          font-size: 12px;
          margin: 6px 0 0;
        }

        .posts-count {
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: 32px;
          height: 32px;
          padding: 0 10px;
          border-radius: 20px;
          background: rgba(0, 240, 255, 0.1);
          color: var(--neon-blue);
          font-size: 13px;
          font-weight: 700;
        }

        /* Пустое состояние */

        .user-empty-posts {
          padding: 45px 20px;
          text-align: center;
          background: rgba(18, 14, 30, 0.45);
          border: 1px dashed var(--border-glow);
          border-radius: 18px;
        }

        .empty-icon {
          font-size: 35px;
          color: var(--neon-blue);
          margin-bottom: 10px;
        }

        .user-empty-posts h3 {
          color: var(--text-main);
          font-size: 17px;
          margin: 0 0 8px;
        }

        .user-empty-posts p {
          color: var(--text-muted);
          font-size: 13px;
          margin: 0;
        }

        /* Публикации */

        .user-posts-list {
          display: flex;
          flex-direction: column;
          gap: 16px;
          width: 100%;
        }

        .user-post-link {
          display: block;
          width: 100%;
          color: inherit;
          text-decoration: none;
        }

        .user-post-card {
          width: 100%;
          padding: 20px;
          box-sizing: border-box;
          background: var(--bg-card);
          border: 1px solid var(--border-glow);
          border-radius: 17px;
          transition: border-color 0.2s, transform 0.2s;
        }

        .user-post-card:hover {
          border-color: var(--neon-blue);
          transform: translateY(-2px);
        }

        .user-post-top {
          display: flex;
          align-items: center;
          gap: 11px;
          margin-bottom: 17px;
          min-width: 0;
        }

        .post-author-avatar {
          width: 40px;
          height: 40px;
          flex: 0 0 40px;
          overflow: hidden;
          border-radius: 50%;
          background: linear-gradient(
            45deg,
            var(--neon-blue),
            var(--neon-purple)
          );
          color: white;
          display: flex;
          justify-content: center;
          align-items: center;
          font-weight: 700;
        }

        .post-author-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .post-author-info {
          display: flex;
          flex-direction: column;
          min-width: 0;
          flex: 1;
        }

        .post-author-info strong {
          color: var(--text-main);
          font-size: 13px;
          overflow-wrap: anywhere;
        }

        .post-author-info span {
          color: var(--text-muted);
          font-size: 11px;
          margin-top: 4px;
        }

        .user-post-top time {
          flex-shrink: 0;
          color: var(--text-muted);
          font-size: 10px;
        }

        .private-label {
          color: var(--neon-purple);
          font-size: 12px;
          margin-bottom: 12px;
        }

        .post-content {
          color: var(--text-main);
          font-size: 14px;
          line-height: 1.7;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }

        .locked-post {
          display: flex;
          align-items: center;
          gap: 13px;
          padding: 15px;
          border-radius: 12px;
          background: rgba(157, 78, 221, 0.08);
          border: 1px solid rgba(157, 78, 221, 0.25);
        }

        .locked-post > span {
          font-size: 25px;
        }

        .locked-post strong {
          color: var(--neon-purple);
          font-size: 13px;
        }

        .locked-post p {
          color: var(--text-muted);
          font-size: 12px;
          margin: 5px 0 0;
        }

        .post-media {
          margin-top: 15px;
          overflow: hidden;
          border-radius: 12px;
        }

        .post-media img,
        .post-media video {
          display: block;
          width: 100%;
          max-height: 500px;
          object-fit: contain;
          border-radius: 12px;
        }

        .post-footer {
          margin-top: 16px;
          padding-top: 13px;
          border-top: 1px solid var(--border-glow);
          color: var(--neon-blue);
          font-size: 12px;
          font-weight: 600;
        }

        /* МОБИЛЬНАЯ ВЕРСИЯ */

        @media (max-width: 768px) {

          .user-page {
            padding: 20px 14px 35px;
            max-width: 100%;
          }

          .user-back {
            margin-bottom: 15px;
          }

          .user-profile-card {
            padding: 18px;
            border-radius: 17px;
            margin-bottom: 27px;
          }

          .user-profile-main {
            gap: 14px;
          }

          .user-avatar {
            width: 68px;
            height: 68px;
            flex: 0 0 68px;
            font-size: 26px;
          }

          .user-info h1 {
            font-size: 19px;
          }

          .user-info p {
            font-size: 12px;
          }

          .user-actions {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 9px;
            margin-top: 20px;
          }

          .user-actions button {
            width: 100%;
            min-height: 48px;
            padding: 9px 7px;
            font-size: 11px;
            line-height: 1.4;
          }

          .user-posts-heading h2 {
            font-size: 19px;
          }

          .user-post-card {
            padding: 16px;
            border-radius: 15px;
          }

          .user-post-top {
            gap: 9px;
          }

          .post-content {
            font-size: 13px;
          }

        }

        /* МАЛЕНЬКИЕ ТЕЛЕФОНЫ */

        @media (max-width: 380px) {

          .user-page {
            padding-left: 10px;
            padding-right: 10px;
          }

          .user-profile-card {
            padding: 14px;
          }

          .user-avatar {
            width: 58px;
            height: 58px;
            flex-basis: 58px;
            font-size: 23px;
          }

          .user-info h1 {
            font-size: 17px;
          }

          .user-actions {
            grid-template-columns: 1fr;
          }

          .user-actions button {
            font-size: 12px;
          }

          .user-post-top time {
            font-size: 9px;
          }

        }

      `}</style>

    </main>
  )
}

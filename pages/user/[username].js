
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'
import styles from '../../styles/UserProfile.module.css'

export default function UserProfile() {
  const [profile, setProfile] = useState(null)
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [currentUser, setCurrentUser] = useState(null)

  const [tiers, setTiers] = useState([])
  const [membership, setMembership] = useState(null)

  const [buyingTierId, setBuyingTierId] = useState(null)
  const [loadingTiers, setLoadingTiers] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const requestIdRef = useRef(null)

  const router = useRouter()
  const { username } = router.query

  useEffect(() => {
    if (!username) return

    let isActive = true

    const fetchUserData = async () => {
      try {
        setLoading(true)
        setError('')
        setSuccess('')

        const { data: userData, error: userError } =
          await supabase.auth.getUser()

        if (!isActive) return

        if (userError) {
          setError('Ошибка авторизации: ' + userError.message)
          return
        }

        const user = userData?.user || null
        setCurrentUser(user)

        const { data: profileData, error: profileError } =
          await supabase
            .from('profiles')
            .select('*')
            .eq('username', username)
            .maybeSingle()

        if (!isActive) return

        if (profileError) {
          setError('Ошибка загрузки профиля: ' + profileError.message)
          return
        }

        if (!profileData) {
          setProfile(null)
          return
        }

        if (user && profileData.id === user.id) {
          router.replace('/profile')
          return
        }

        setProfile(profileData)

        // Загружаем публикации
        const { data: postsData, error: postsError } =
          await supabase
            .from('posts')
            .select(
              'id, user_id, content, media_url, media_type, visibility, access_type, created_at'
            )
            .eq('user_id', profileData.id)
            .order('created_at', { ascending: false })

        if (!isActive) return

        if (postsError) {
          setError('Ошибка загрузки публикаций: ' + postsError.message)
          return
        }

        const checkedPosts = await Promise.all(
          (postsData || []).map(async (post) => {
            if (!user) {
              return {
                ...post,
                canView:
                  post.visibility === 'public' &&
                  post.access_type === 'free',
              }
            }

            const { data: accessData, error: accessError } =
              await supabase.rpc('can_access_post', {
                p_post_id: post.id,
              })

            return {
              ...post,
              canView: !accessError && accessData === true,
            }
          })
        )

        if (!isActive) return

        setPosts(checkedPosts)

       // Загружаем тарифы по возрастанию цены
setLoadingTiers(true)

const { data: tiersData, error: tiersError } =
  await supabase
    .from('creator_membership_tiers')
    .select(
      'id, creator_id, tier_name, description, benefits, monthly_price, sort_order'
    )
    .eq('creator_id', profileData.id)
    .eq('status', 'active')
    .order('monthly_price', { ascending: true })
    .order('sort_order', { ascending: true })

if (!isActive) return

if (tiersError) {
  console.error('Ошибка загрузки тарифов:', tiersError)
  setTiers([])
} else {
  setTiers(tiersData || [])
}

setLoadingTiers(false)
        // Загружаем членство
        if (user) {
          const { data: membershipData, error: membershipError } =
            await supabase
              .from('creator_memberships')
              .select(
                'id, subscriber_id, creator_id, tier_id, status, current_period_start, current_period_end, cancel_at_period_end'
              )
              .eq('subscriber_id', user.id)
              .eq('creator_id', profileData.id)
              .maybeSingle()

          if (!isActive) return

          if (membershipError) {
            console.error('Ошибка загрузки членства:', membershipError)
          } else {
            setMembership(membershipData || null)
          }
        } else {
          setMembership(null)
        }
      } catch (unexpectedError) {
        if (isActive) {
          setError(
            'Неожиданная ошибка: ' +
              (unexpectedError?.message || 'Попробуйте позже')
          )
        }
      } finally {
        if (isActive) {
          setLoading(false)
          setLoadingTiers(false)
        }
      }
    }

    fetchUserData()

    return () => {
      isActive = false
    }
  }, [username, router])

  // Оформление бесплатного или платного членства
  const handlePurchaseMembership = async (tier) => {
    if (!currentUser) {
      router.push('/login')
      return
    }

    if (buyingTierId) return

    if (
      membership?.status === 'active' &&
      new Date(membership.current_period_end) > new Date()
    ) {
      setError(
        'У вас уже есть активное членство у этого автора. Смена тарифа пока недоступна.'
      )
      return
    }

    const price = Number(tier.monthly_price)

    if (!Number.isFinite(price) || price < 0) {
      setError('Некорректная стоимость тарифа.')
      return
    }

    const isFree = price === 0

    const confirmed = window.confirm(
      isFree
        ? `Оформить бесплатный тариф «${tier.tier_name}» на один месяц?`
        : `Оформить тариф «${tier.tier_name}» за ${price.toFixed(2)} TMT на один месяц?\n\nСредства будут списаны с вашего внутреннего кошелька NEOVOID.`
    )

    if (!confirmed) return

    setBuyingTierId(tier.id)
    setError('')
    setSuccess('')

    try {
      let data
      let rpcError

      if (isFree) {
        const result = await supabase.rpc(
          'subscribe_to_free_creator_membership',
          {
            p_tier_id: tier.id,
          }
        )

        data = result.data
        rpcError = result.error
      } else {
        if (!requestIdRef.current) {
          requestIdRef.current = crypto.randomUUID()
        }

        const result = await supabase.rpc(
          'purchase_creator_membership',
          {
            p_tier_id: tier.id,
            p_request_id: requestIdRef.current,
          }
        )

        data = result.data
        rpcError = result.error
      }

      if (rpcError) {
        setError(
          'Не удалось оформить членство: ' + rpcError.message
        )
        return
      }

      if (!data || data.success !== true) {
        setError(data?.message || 'Оформление не было завершено.')
        return
      }

      requestIdRef.current = null

      setSuccess(
        isFree
          ? `Вы оформили бесплатный тариф «${tier.tier_name}».`
          : `Вы оформили тариф «${tier.tier_name}» за ${price.toFixed(2)} TMT.`
      )

      // Обновляем членство
      const { data: updatedMembership, error: refreshError } =
        await supabase
          .from('creator_memberships')
          .select(
            'id, subscriber_id, creator_id, tier_id, status, current_period_start, current_period_end, cancel_at_period_end'
          )
          .eq('subscriber_id', currentUser.id)
          .eq('creator_id', profile.id)
          .maybeSingle()

      if (!refreshError) {
        setMembership(updatedMembership || null)
      } else {
        console.error('Ошибка обновления членства:', refreshError)
      }

      // Обновляем доступ к публикациям
      const updatedPosts = await Promise.all(
        posts.map(async (post) => {
          const { data: accessData, error: accessError } =
            await supabase.rpc('can_access_post', {
              p_post_id: post.id,
            })

          return {
            ...post,
            canView: !accessError && accessData === true,
          }
        })
      )

      setPosts(updatedPosts)
    } catch (unexpectedError) {
      setError(
        'Ошибка оформления: ' +
          (unexpectedError?.message || 'Попробуйте позже')
      )
    } finally {
      setBuyingTierId(null)
    }
  }

  const isMe = currentUser?.id === profile?.id

  const activeMembership =
    membership?.status === 'active' &&
    new Date(membership.current_period_end) > new Date()

  const currentTier = activeMembership
    ? tiers.find((tier) => tier.id === membership.tier_id)
    : null

  // Загрузка
  if (loading) {
    return (
      <div className={styles.userPageLoading}>
        <div className={styles.loadingSpinner} />
        <p>Загрузка профиля...</p>
      </div>
    )
  }

  // Пользователь не найден
  if (!profile) {
    return (
      <div className={styles.userNotFound}>
        <h2>Пользователь не найден</h2>
        <p>Возможно, этот профиль больше не существует.</p>

        <Link href="/">
          Вернуться в ленту
        </Link>
      </div>
    )
  }

  return (
    <main className={styles.userPage}>

      <div className={styles.userBack}>
        <Link href="/">
          <span>←</span> Назад в ленту
        </Link>
      </div>

      {(error || success) && (
        <div
          className={`${styles.userMessage} ${
            error ? styles.error : styles.success
          }`}
        >
          {error || success}

          <button
            onClick={() => {
              setError('')
              setSuccess('')
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Профиль автора */}
      <section className={styles.userProfileCard}>

        <div className={styles.userProfileMain}>

          <div className={styles.userAvatar}>
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.display_name || 'Аватар'}
              />
            ) : (
              profile.display_name?.charAt(0).toUpperCase() || '?'
            )}
          </div>

          <div className={styles.userInfo}>
            <h1>{profile.display_name || 'Пользователь'}</h1>
            <p>@{profile.username}</p>
          </div>

        </div>

        {!isMe && (
          <div className={styles.userActions}>
            <button
              onClick={() =>
                router.push(
                  `/chats?user=${encodeURIComponent(profile.id)}`
                )
              }
              className={styles.userMessageButton}
            >
              Написать
            </button>
          </div>
        )}

      </section>

      {/* Подписки автора */}
      {!isMe && (
        <section className={styles.membershipSection}>

          <div className={styles.membershipHeading}>
            <div>
              <h2>Подписка автора</h2>
              <p>
                Получите доступ к эксклюзивным публикациям автора
              </p>
            </div>
          </div>

          {loadingTiers ? (
            <div className={styles.membershipEmpty}>
              Загрузка тарифов...
            </div>
          ) : tiers.length === 0 ? (
            <div className={styles.membershipEmpty}>
              У этого автора пока нет доступных тарифов.
            </div>
          ) : (
            <>
              {activeMembership && (
                <div className={styles.membershipCurrent}>
                  <strong>Активное членство</strong>

                  <p>
                    Тариф: {currentTier?.tier_name || 'Активный тариф'}
                  </p>

                  <p>
                    Действует до:{' '}
                    {new Date(
                      membership.current_period_end
                    ).toLocaleDateString('ru-RU')}
                  </p>
                </div>
              )}

              <div className={styles.membershipTiers}>

                {tiers.map((tier) => {
                  const isCurrentTier =
                    activeMembership &&
                    membership.tier_id === tier.id

                  const isFree = Number(tier.monthly_price) === 0

                  return (
                    <article
                      key={tier.id}
                      className={`${styles.membershipTier} ${
                        isCurrentTier ? styles.currentTier : ''
                      }`}
                    >

                      <div className={styles.tierTop}>
                        <h3>{tier.tier_name}</h3>

                        {isCurrentTier && (
                          <span className={styles.tierCurrentLabel}>
                            Ваш тариф
                          </span>
                        )}
                      </div>

                      {tier.description && (
                        <p className={styles.tierDescription}>
                          {tier.description}
                        </p>
                      )}

                      <div className={styles.tierPrice}>
                        {isFree
                          ? 'Бесплатно'
                          : Number(tier.monthly_price).toFixed(2)}

                        {!isFree && (
                          <span> TMT / месяц</span>
                        )}

                        {isFree && (
                          <span> / месяц</span>
                        )}
                      </div>

                      {Array.isArray(tier.benefits) &&
                        tier.benefits.length > 0 && (
                          <ul className={styles.tierBenefits}>
                            {tier.benefits.map((benefit, index) => (
                              <li key={index}>
                                <span>✓</span>
                                {benefit}
                              </li>
                            ))}
                          </ul>
                        )}

                      <button
                        className={`${styles.tierBuyButton} ${
                          isCurrentTier ? styles.tierActiveButton : ''
                        }`}
                        disabled={
                          Boolean(buyingTierId) ||
                          activeMembership
                        }
                        onClick={() =>
                          handlePurchaseMembership(tier)
                        }
                      >
                        {buyingTierId === tier.id
                          ? 'Оформление...'
                          : isCurrentTier
                          ? 'Ваш текущий тариф'
                          : activeMembership
                          ? 'Есть активное членство'
                          : isFree
                          ? 'Подписаться бесплатно'
                          : 'Оформить подписку'}
                      </button>

                    </article>
                  )
                })}

              </div>
            </>
          )}

        </section>
      )}

      {/* Публикации */}
      <section className={styles.userPostsSection}>

        <div className={styles.userPostsHeading}>
          <div>
            <h2>Публикации</h2>
            <p>Записи пользователя @{profile.username}</p>
          </div>

          <span className={styles.postsCount}>
            {posts.length}
          </span>
        </div>

        {posts.length === 0 ? (
          <div className={styles.userEmptyPosts}>
            <div className={styles.emptyIcon}>✦</div>

            <h3>Пока здесь тихо</h3>

            <p>
              У этого пользователя пока нет публикаций.
            </p>
          </div>
        ) : (
          <div className={styles.userPostsList}>

            {posts.map((post) => (
              <Link
                key={post.id}
                href={`/post/${post.id}`}
                className={styles.userPostLink}
              >
                <article className={styles.userPostCard}>

                  <div className={styles.userPostTop}>

                    <div className={styles.postAuthorAvatar}>
                      {profile.avatar_url ? (
                        <img src={profile.avatar_url} alt="" />
                      ) : (
                        profile.display_name?.charAt(0).toUpperCase() || '?'
                      )}
                    </div>

                    <div className={styles.postAuthorInfo}>
                      <strong>{profile.display_name}</strong>
                      <span>@{profile.username}</span>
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
                    <div className={styles.privateLabel}>
                      Закрытая публикация
                    </div>
                  )}

                  <div className={styles.postContent}>

                    {post.canView ? (
                      <>
                        {post.content?.length > 250
                          ? post.content.substring(0, 250) + '...'
                          : post.content}
                      </>
                    ) : (
                      <div className={styles.lockedPost}>
                        <span>🔒</span>

                        <div>
                          <strong>Закрытая публикация</strong>

                          <p>
                            Оформите подходящий тариф автора,
                            чтобы получить доступ к содержимому.
                          </p>
                        </div>
                      </div>
                    )}

                  </div>

                  {post.canView && post.media_url && (
                    <div className={styles.postMedia}>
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

                  <div className={styles.postFooter}>
                    Открыть публикацию →
                  </div>

                </article>
              </Link>
            ))}

          </div>
        )}

      </section>

    </main>
  )
}

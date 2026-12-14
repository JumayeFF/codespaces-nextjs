import CreatorTiersManager from '../components/CreatorTiersManager'
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'

export default function Profile() {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [creatorProfile, setCreatorProfile] = useState(null)

  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')

  const [creatorName, setCreatorName] = useState('')
  const [creatorCategory, setCreatorCategory] = useState('')

  const [theme, setTheme] = useState('dark')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [creatorLoading, setCreatorLoading] = useState(false)

  const [message, setMessage] = useState({ text: '', type: '' })
  const [creatorMessage, setCreatorMessage] = useState({
    text: '',
    type: '',
  })

  const router = useRouter()

  // Загрузка сохранённой темы
  
// Загрузка сохранённой темы
useEffect(() => {
  const availableThemes = [
    'dark',
    'light',
    'black-red',
    'orange',
    'navy',
    'green-milk',
  ]

  try {
    const savedTheme = localStorage.getItem('neovoid-theme')
    const selectedTheme = availableThemes.includes(savedTheme)
      ? savedTheme
      : 'dark'

    setTheme(selectedTheme)
    document.documentElement.setAttribute('data-theme', selectedTheme)
  } catch (error) {
    console.error('Ошибка загрузки темы:', error)
    document.documentElement.setAttribute('data-theme', 'dark')
  }
}, [])


  // Изменение темы
  const handleThemeChange = (newTheme) => {
  setTheme(newTheme)

  try {
    localStorage.setItem('neovoid-theme', newTheme)
  } catch (error) {
    console.error('Ошибка сохранения темы:', error)
  }

  document.documentElement.setAttribute('data-theme', newTheme)

  window.dispatchEvent(
    new CustomEvent('neovoid-theme-change', {
      detail: newTheme,
    })
  )
}

  // Загрузка данных
  useEffect(() => {
    let isActive = true

    const fetchData = async () => {
      try {
        const {
          data: { user: authUser },
          error,
        } = await supabase.auth.getUser()

        if (!isActive) return

        if (error || !authUser) {
          router.replace('/login')
          return
        }

        setUser(authUser)

        const [
          profileResult,
          walletResult,
          creatorResult,
        ] = await Promise.all([
          supabase
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .maybeSingle(),

          supabase
            .from('wallets')
            .select('*')
            .eq('user_id', authUser.id)
            .maybeSingle(),

          supabase
            .from('creator_profiles')
            .select(
              'id, creator_name, category, verification_status, monetization_enabled'
            )
            .eq('user_id', authUser.id)
            .maybeSingle(),
        ])

        if (!isActive) return

        if (profileResult.error) {
          console.error('Ошибка загрузки профиля:', profileResult.error)
        }

        if (walletResult.error) {
          console.error('Ошибка загрузки кошелька:', walletResult.error)
        }

        if (creatorResult.error) {
          console.error(
            'Ошибка загрузки профиля автора:',
            creatorResult.error
          )
        }

        const profileData = profileResult.data
        const creatorData = creatorResult.data

        setProfile(profileData)
        setWallet(walletResult.data)
        setCreatorProfile(creatorData)

        setDisplayName(profileData?.display_name || '')
        setUsername(profileData?.username || '')

        setCreatorName(
          creatorData?.creator_name ||
          profileData?.display_name ||
          ''
        )

        setCreatorCategory(creatorData?.category || '')

      } catch (error) {
        console.error('Ошибка загрузки:', error)
      } finally {
        if (isActive) setLoading(false)
      }
    }

    fetchData()

    return () => {
      isActive = false
    }
  }, [router])

  // Сохранение личного профиля
  const handleSave = async (event) => {
    event.preventDefault()

    if (!user) {
      setMessage({
        text: 'Пользователь не найден. Войдите снова.',
        type: 'error',
      })
      return
    }

    const cleanDisplayName = displayName.trim()
    const cleanUsername = username.trim().toLowerCase()

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      setMessage({
        text: 'Юзернейм должен содержать от 3 до 20 символов: латиница, цифры и _',
        type: 'error',
      })
      return
    }

    if (
      cleanDisplayName.length < 1 ||
      cleanDisplayName.length > 60
    ) {
      setMessage({
        text: 'Имя должно содержать от 1 до 60 символов',
        type: 'error',
      })
      return
    }

    setSaving(true)
    setMessage({ text: '', type: '' })

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: cleanDisplayName,
          username: cleanUsername,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

      if (error) {
        if (error.code === '23505') {
          setMessage({
            text: 'Этот юзернейм уже занят. Попробуйте другой.',
            type: 'error',
          })
        } else {
          setMessage({
            text: 'Ошибка сохранения: ' + error.message,
            type: 'error',
          })
        }

        return
      }

      setProfile((previousProfile) => ({
        ...previousProfile,
        display_name: cleanDisplayName,
        username: cleanUsername,
      }))

      setDisplayName(cleanDisplayName)
      setUsername(cleanUsername)

      setMessage({
        text: 'Профиль успешно обновлён!',
        type: 'success',
      })
    } catch (error) {
      setMessage({
        text: 'Неожиданная ошибка: ' +
          (error?.message || 'Попробуйте позже'),
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  // Создание заявки автора
  const handleCreatorRequest = async (event) => {
    event.preventDefault()

    if (!user) {
      setCreatorMessage({
        text: 'Необходимо авторизоваться.',
        type: 'error',
      })
      return
    }

    const cleanName = creatorName.trim()
    const cleanCategory = creatorCategory.trim()

    if (cleanName.length < 2 || cleanName.length > 80) {
      setCreatorMessage({
        text: 'Имя автора должно содержать от 2 до 80 символов.',
        type: 'error',
      })
      return
    }

    if (!cleanCategory) {
      setCreatorMessage({
        text: 'Укажите категорию автора.',
        type: 'error',
      })
      return
    }

    setCreatorLoading(true)
    setCreatorMessage({ text: '', type: '' })

    try {
      const { data, error } = await supabase.rpc(
        'request_creator_profile',
        {
          p_creator_name: cleanName,
          p_category: cleanCategory,
        }
      )

      if (error) {
        setCreatorMessage({
          text: 'Не удалось отправить заявку: ' + error.message,
          type: 'error',
        })
        return
      }

      if (!data?.success) {
        setCreatorMessage({
          text: data?.message || 'Не удалось создать профиль автора.',
          type: 'error',
        })
        return
      }

      setCreatorProfile({
        id: data.creator_profile_id,
        creator_name: data.creator_name,
        category: cleanCategory,
        verification_status: data.verification_status,
        monetization_enabled: data.monetization_enabled,
      })

      setCreatorMessage({
        text: 'Профиль автора создан. Заявка ожидает проверки.',
        type: 'success',
      })

    } catch (error) {
      setCreatorMessage({
        text: 'Неожиданная ошибка: ' +
          (error?.message || 'Попробуйте позже'),
        type: 'error',
      })
    } finally {
      setCreatorLoading(false)
    }
  }

  // Выход из аккаунта
  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setMessage({
        text: 'Не удалось выйти: ' + error.message,
        type: 'error',
      })
      return
    }

    router.replace('/login')
  }

  if (loading) {
    return (
      <div className="profile-loading">
        Загрузка...
      </div>
    )
  }

  const creatorStatus = creatorProfile?.verification_status

  return (
    <div className="profile-page">

      {/* Карточка пользователя */}
      <div className="pandora-card profile-main-card">
        <div className="profile-main-info">

          <div className="profile-avatar">
            {profile?.display_name?.charAt(0).toUpperCase() || '?'}
          </div>

          <div className="profile-identity">
            <h2>{profile?.display_name || 'Пользователь'}</h2>
            <p>@{profile?.username || 'username'}</p>
          </div>

          <div className="profile-balance">
            <p>Баланс</p>
            <div>{wallet?.balance ?? 0} TMT</div>
          </div>

        </div>
      </div>

      {/* Настройки профиля */}
      <div className="pandora-card profile-settings-card">

        <div className="profile-section-heading">
          <div>
            <h2>Настройки профиля</h2>
            <p>Управление личной информацией</p>
          </div>

          <span className="settings-icon">⚙</span>
        </div>

        {message.text && (
          <div className={`profile-message ${message.type}`}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSave} className="profile-settings-form">

          <div className="profile-field">
            <label>Отображаемое имя</label>

            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="pandora-input"
              placeholder="Ваше имя"
              required
              maxLength={60}
            />
          </div>

          <div className="profile-field">
            <label>Юзернейм (@)</label>

            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="pandora-input"
              placeholder="username"
              required
              maxLength={20}
            />

            <p className="profile-link-preview">
              Ваша ссылка: /user/{username.trim().toLowerCase() || 'username'}
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="pandora-button profile-save-button"
          >
            {saving ? 'Сохранение...' : 'Сохранить изменения'}
          </button>

        </form>

        
{/* Оформление */}
<div className="profile-settings-divider" />

<div className="theme-settings">
  <div className="theme-settings-heading">
    <div>
      <h3>Оформление</h3>
      <p>Выберите внешний вид Golda</p>
    </div>

    <span className="theme-settings-icon">◐</span>
  </div>

  <div className="theme-options">

    {[
      {
        id: 'dark',
        name: 'Тёмная',
        description: 'Dark mode',
        colors: ['#080910', '#171923', '#8299ed'],
      },
      {
        id: 'light',
        name: 'Светлая',
        description: 'Light mode',
        colors: ['#e7e9f2', '#ffffff', '#8299d5'],
      },
      {
        id: 'black-red',
        name: 'Black & Red',
        description: 'Чёрный и красный',
        colors: ['#090909', '#222225', '#e13b43'],
      },
      {
        id: 'orange',
        name: 'Orange',
        description: 'Тёмный и оранжевый',
        colors: ['#120d09', '#2a1c14', '#f28c32'],
      },
      {
        id: 'navy',
        name: 'Navy',
        description: 'Глубокий синий',
        colors: ['#080f1d', '#142237', '#6289c5'],
      },
      {
        id: 'green-milk',
        name: 'Green & Milk',
        description: 'Зелёный и молочный',
        colors: ['#101b15', '#263c2d', '#a9c99a'],
      },
    ].map((item) => (
      <button
        key={item.id}
        type="button"
        className={`theme-option ${
          theme === item.id ? 'selected' : ''
        }`}
        onClick={() => handleThemeChange(item.id)}
        aria-pressed={theme === item.id}
      >
        <span
          className="theme-preview"
          style={{
            background: item.colors[0],
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {item.colors.map((color, index) => (
            <span
              key={index}
              style={{
                background: color,
                display: 'block',
                width: '12px',
                height: '12px',
                borderRadius: '50%',
              }}
            />
          ))}
        </span>

        <span className="theme-option-info">
          <strong>{item.name}</strong>
          <small>{item.description}</small>
        </span>

        <span className="theme-check">
          {theme === item.id ? '✓' : ''}
        </span>
      </button>
    ))}

  </div>
</div>


        <div className="profile-settings-divider" />

        {/* Монетизация */}
        <section className="creator-settings">

          <div className="creator-heading">
            <div>
              <h2>Монетизация</h2>
              <p>Создайте страницу автора и получайте доход от подписчиков</p>
            </div>

            <span className="creator-heading-icon">✦</span>
          </div>

          {creatorMessage.text && (
            <div className={`profile-message ${creatorMessage.type}`}>
              {creatorMessage.text}
            </div>
          )}

          {!creatorProfile ? (
            <form
              className="creator-request-form"
              onSubmit={handleCreatorRequest}
            >
              <div className="creator-info-note">
                Каждый пользователь NEOVOID может стать автором.
                После подачи заявки администрация проверит профиль.
              </div>

              <div className="profile-field">
                <label>Имя автора</label>

                <input
                  type="text"
                  className="pandora-input"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="Например, Neovoid Studio"
                  minLength={2}
                  maxLength={80}
                  required
                />
              </div>

              <div className="profile-field">
                <label>Категория</label>

                <input
                  type="text"
                  className="pandora-input"
                  value={creatorCategory}
                  onChange={(e) => setCreatorCategory(e.target.value)}
                  placeholder="Например, Дизайн, Музыка, Образование"
                  maxLength={100}
                  required
                />
              </div>

              <button
                type="submit"
                className="pandora-button creator-submit-button"
                disabled={creatorLoading}
              >
                {creatorLoading
                  ? 'Отправка заявки...'
                  : 'Стать автором'}
              </button>
            </form>
          ) : (
            <div className="creator-status-card">

              <div className="creator-status-top">
                <div>
                  <span className="creator-status-label">
                    Профиль автора
                  </span>

                  <h3>{creatorProfile.creator_name}</h3>
                  <p>{creatorProfile.category}</p>
                </div>

                <span className={`creator-status-badge ${creatorStatus || ''}`}>
                  {creatorStatus === 'pending'
                    ? 'На проверке'
                    : creatorStatus === 'verified'
                    ? 'Подтверждён'
                    : creatorStatus === 'rejected'
                    ? 'Отклонён'
                    : 'Неизвестный статус'}
                </span>
              </div>

              {creatorStatus === 'pending' && (
                <div className="creator-status-description">
                  Заявка отправлена. После проверки администрацией
                  здесь появятся дальнейшие настройки.
                </div>
              )}

              {creatorStatus === 'rejected' && (
                <div className="creator-status-description rejected">
                  Заявка отклонена. Для уточнения причины обратитесь
                  к администрации NEOVOID.
                </div>
              )}

              {creatorStatus === 'verified' && (
                <div className="creator-status-description">
                  Ваш профиль автора подтверждён.

                  {creatorProfile.monetization_enabled ? (
                    <p className="creator-enabled-text">
                      Монетизация активна. Следующий этап —
                      настройка тарифов подписки.
                    </p>
                  ) : (
                    <p>
                      Профиль подтверждён. Ожидайте включения
                      монетизации администрацией.
                    </p>
                  )}
                </div>
              )}

            </div>
          )}
          {creatorStatus === 'verified' &&
            creatorProfile.monetization_enabled &&
            user?.id && (
              <CreatorTiersManager creatorId={user.id} />
            )}
        </section>

        <div className="profile-settings-divider" />

        {/* Выход */}
        <button
          onClick={handleSignOut}
          className="profile-logout-button"
        >
          <span>↪</span>
          Выйти из аккаунта
        </button>

      </div>
    </div>
  )
}

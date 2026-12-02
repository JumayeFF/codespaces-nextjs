
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'

export default function Profile() {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)

  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')

  const [theme, setTheme] = useState('dark')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ text: '', type: '' })

  const router = useRouter()

  // Загружаем сохранённую тему
  useEffect(() => {
    const savedTheme = localStorage.getItem('neovoid-theme') || 'dark'
    setTheme(savedTheme)
  }, [])

  // Изменение темы
  const handleThemeChange = (newTheme) => {
    setTheme(newTheme)

    localStorage.setItem('neovoid-theme', newTheme)

    window.dispatchEvent(
      new CustomEvent('neovoid-theme-change', {
        detail: newTheme,
      })
    )
  }

  // Загрузка профиля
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

        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authUser.id)
          .single()

        if (!isActive) return

        if (profileError) {
          console.error('Ошибка загрузки профиля:', profileError)
        }

        const { data: walletData } = await supabase
          .from('wallets')
          .select('*')
          .eq('user_id', authUser.id)
          .maybeSingle()

        if (!isActive) return

        setProfile(profileData)
        setWallet(walletData)

        setDisplayName(profileData?.display_name || '')
        setUsername(profileData?.username || '')
      } catch (error) {
        console.error('Ошибка:', error)
      } finally {
        if (isActive) setLoading(false)
      }
    }

    fetchData()

    return () => {
      isActive = false
    }
  }, [router])

  // Сохранение настроек профиля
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
            <div>{wallet?.balance || 0} TMT</div>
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

        {/* Выбор темы */}
        <div className="profile-settings-divider" />

        <div className="theme-settings">
          <div className="theme-settings-heading">
            <div>
              <h3>Оформление</h3>
              <p>Выберите внешний вид NEOVOID</p>
            </div>
            <span className="theme-settings-icon">◐</span>
          </div>

          <div className="theme-options">

            <button
              type="button"
              className={`theme-option ${theme === 'dark' ? 'selected' : ''}`}
              onClick={() => handleThemeChange('dark')}
              aria-pressed={theme === 'dark'}
            >
              <span className="theme-preview dark-preview">
                <span />
                <span />
                <span />
              </span>

              <span className="theme-option-info">
                <strong>Тёмная</strong>
                <small>Dark mode</small>
              </span>

              <span className="theme-check">
                {theme === 'dark' ? '✓' : ''}
              </span>
            </button>

            <button
              type="button"
              className={`theme-option ${theme === 'light' ? 'selected' : ''}`}
              onClick={() => handleThemeChange('light')}
              aria-pressed={theme === 'light'}
            >
              <span className="theme-preview light-preview">
                <span />
                <span />
                <span />
              </span>

              <span className="theme-option-info">
                <strong>Светлая</strong>
                <small>Light mode</small>
              </span>

              <span className="theme-check">
                {theme === 'light' ? '✓' : ''}
              </span>
            </button>

          </div>
        </div>

        <div className="profile-settings-divider" />

        <button
          onClick={handleSignOut}
          className="profile-logout-button"
        >
          <span>↪</span>
          Выйти из аккаунта
        </button>

      </div>

      <style jsx>{`
        .profile-page {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 50px 16px;
          gap: 20px;
        }

        .profile-page :global(.pandora-card) {
          width: 100%;
          max-width: 600px;
          box-sizing: border-box;
        }

        .profile-loading {
          color: var(--blue);
          text-align: center;
          margin-top: 20vh;
        }

        .profile-main-card {
          padding: 24px;
        }

        .profile-main-info {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .profile-avatar {
          width: 76px;
          height: 76px;
          flex: 0 0 76px;
          border-radius: 22px;
          background: linear-gradient(135deg, #8299ed, #9a83cf 55%, #6e75b9);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 30px;
          font-weight: 800;
          color: white;
          box-shadow: 0 0 20px rgba(130, 153, 237, .25);
        }

        .profile-identity {
          min-width: 0;
          flex: 1;
        }

        .profile-identity h2 {
          margin: 0 0 5px;
          color: var(--text-main);
          font-size: 20px;
          overflow-wrap: anywhere;
        }

        .profile-identity p {
          margin: 0;
          color: var(--text-muted);
          font-size: 14px;
        }

        .profile-balance {
          text-align: right;
          flex-shrink: 0;
        }

        .profile-balance p {
          margin: 0 0 5px;
          color: var(--text-muted);
          font-size: 11px;
          text-transform: uppercase;
        }

        .profile-balance div {
          font-size: 21px;
          font-weight: 800;
          color: var(--blue);
        }

        .profile-settings-card {
          padding: 24px;
        }

        .profile-section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 24px;
        }

        .profile-section-heading h2 {
          margin: 0 0 5px;
          font-size: 19px;
          color: var(--text-main);
        }

        .profile-section-heading p {
          margin: 0;
          font-size: 12px;
          color: var(--text-muted);
        }

        .settings-icon,
        .theme-settings-icon {
          width: 42px;
          height: 42px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 14px;
          background: var(--blue-soft);
          color: var(--blue);
          font-size: 21px;
        }

        .profile-settings-form {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .profile-field label {
          display: block;
          margin-bottom: 8px;
          color: var(--text-muted);
          font-size: 13px;
        }

        .profile-field :global(.pandora-input) {
          width: 100%;
          box-sizing: border-box;
        }

        .profile-link-preview {
          margin: 7px 0 0;
          font-size: 12px;
          color: var(--text-muted);
          overflow-wrap: anywhere;
        }

        .profile-save-button {
          margin-top: 5px;
          width: 100%;
        }

        .profile-message {
          padding: 12px;
          border-radius: 10px;
          margin-bottom: 20px;
          font-size: 13px;
          overflow-wrap: anywhere;
        }

        .profile-message.error {
          background: rgba(255, 77, 77, .1);
          color: #ff7777;
          border: 1px solid rgba(255, 77, 77, .35);
        }

        .profile-message.success {
          background: rgba(100, 210, 160, .1);
          color: #83d6ae;
          border: 1px solid rgba(100, 210, 160, .35);
        }

        .profile-settings-divider {
          height: 1px;
          background: var(--border);
          margin: 26px 0 20px;
        }

        .theme-settings {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        .theme-settings-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .theme-settings-heading h3 {
          margin: 0 0 5px;
          color: var(--text-main);
          font-size: 15px;
          font-weight: 800;
        }

        .theme-settings-heading p {
          margin: 0;
          color: var(--text-muted);
          font-size: 12px;
        }

        .theme-options {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }

        .theme-option {
          display: flex;
          align-items: center;
          gap: 11px;
          min-width: 0;
          padding: 12px;
          border: 1px solid var(--border);
          border-radius: 15px;
          background: var(--bg-card);
          color: var(--text-main);
          text-align: left;
          cursor: pointer;
          transition: .2s ease;
        }

        .theme-option:hover {
          border-color: var(--border-hover);
          transform: translateY(-2px);
        }

        .theme-option.selected {
          border-color: var(--blue);
          background: var(--blue-soft);
          box-shadow: 0 0 0 2px var(--blue-soft);
        }

        .theme-preview {
          width: 43px;
          height: 43px;
          flex-shrink: 0;
          padding: 7px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          border-radius: 10px;
          overflow: hidden;
        }

        .dark-preview {
          background: #0c0e18;
          border: 1px solid #343953;
        }

        .dark-preview span {
          height: 6px;
          border-radius: 4px;
          background: #8299ed;
        }

        .dark-preview span:nth-child(2) {
          width: 75%;
          background: #9a83cf;
        }

        .dark-preview span:nth-child(3) {
          width: 55%;
          background: #424a70;
        }

        .light-preview {
          background: #f0f2fa;
          border: 1px solid #d5d9e8;
        }

        .light-preview span {
          height: 6px;
          border-radius: 4px;
          background: #8299ed;
        }

        .light-preview span:nth-child(2) {
          width: 75%;
          background: #9a83cf;
        }

        .light-preview span:nth-child(3) {
          width: 55%;
          background: #c4c9dc;
        }

        .theme-option-info {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
          flex: 1;
        }

        .theme-option-info strong {
          font-size: 12px;
        }

        .theme-option-info small {
          color: var(--text-muted);
          font-size: 10px;
        }

        .theme-check {
          width: 19px;
          height: 19px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 1px solid var(--border-hover);
          border-radius: 50%;
          color: white;
          font-size: 11px;
        }

        .theme-option.selected .theme-check {
          background: var(--blue);
          border-color: var(--blue);
        }

        .profile-logout-button {
          width: 100%;
          padding: 13px;
          border-radius: 12px;
          border: 1px solid rgba(255, 77, 77, .4);
          background: rgba(255, 77, 77, .08);
          color: #ff7777;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          transition: .2s;
        }

        .profile-logout-button:hover {
          background: rgba(255, 77, 77, .16);
        }

        .profile-logout-button span {
          margin-right: 8px;
        }

        @media (max-width: 480px) {
          .profile-page {
            padding: 24px 12px 100px;
          }

          .profile-main-card,
          .profile-settings-card {
            padding: 18px;
          }

          .profile-main-info {
            gap: 12px;
          }

          .profile-avatar {
            width: 58px;
            height: 58px;
            flex-basis: 58px;
            border-radius: 17px;
            font-size: 24px;
          }

          .profile-identity h2 {
            font-size: 16px;
          }

          .profile-identity p {
            font-size: 12px;
          }

          .profile-balance div {
            font-size: 16px;
          }

          .profile-balance p {
            font-size: 10px;
          }

          .theme-options {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  )
}

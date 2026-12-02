
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'

export default function Profile() {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)

  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ text: '', type: '' })

  const router = useRouter()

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

  // Сохранение настроек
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
          color: var(--neon-blue);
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
          background: linear-gradient(
            135deg,
            #8299ed,
            #9a83cf 55%,
            #6e75b9
          );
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
          color: var(--neon-blue);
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

        .settings-icon {
          width: 42px;
          height: 42px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 14px;
          background: rgba(130, 153, 237, .12);
          color: #a9b8ff;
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
          background: var(--border-glow);
          margin: 26px 0 20px;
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
        }
      `}</style>
    </div>
  )
}

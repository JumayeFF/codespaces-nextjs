import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Settings() {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ text: '', type: '' })
  const router = useRouter()

  useEffect(() => {
    let isActive = true

    const fetchProfile = async () => {
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser()

        if (!isActive) return

        if (userError || !userData?.user) {
          router.replace('/login')
          return
        }

        const currentUser = userData.user
        setUser(currentUser)

        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', currentUser.id)
          .maybeSingle()

        if (!isActive) return

        if (profileError) {
          setMessage({
            text: 'Не удалось загрузить профиль: ' + profileError.message,
            type: 'error',
          })
        }

        if (profileData) {
          setProfile(profileData)
          setDisplayName(profileData.display_name || '')
          setUsername(profileData.username || '')
        }
      } catch (error) {
        if (isActive) {
          setMessage({
            text: 'Неожиданная ошибка: ' + (error?.message || 'Попробуйте позже'),
            type: 'error',
          })
        }
      } finally {
        if (isActive) setLoading(false)
      }
    }

    fetchProfile()

    return () => {
      isActive = false
    }
  }, [router])

  const handleSave = async (event) => {
    event.preventDefault()

    if (!user) {
      setMessage({ text: 'Пользователь не найден. Войдите снова.', type: 'error' })
      return
    }

    const cleanDisplayName = displayName.trim()
    const cleanUsername = username.trim().toLowerCase()

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      setMessage({
        text: 'Юзернейм должен быть от 3 до 20 символов: только латиница, цифры и _',
        type: 'error',
      })
      return
    }

    if (cleanDisplayName.length < 1 || cleanDisplayName.length > 60) {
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

      setMessage({
        text: 'Профиль успешно обновлён!',
        type: 'success',
      })
    } catch (error) {
      setMessage({
        text: 'Неожиданная ошибка: ' + (error?.message || 'Попробуйте позже'),
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/login')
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
          href="/profile"
          style={{
            color: 'var(--neon-blue)',
            textDecoration: 'none',
          }}
        >
          ← Назад в профиль
        </Link>
      </div>

      <div
        className="pandora-card"
        style={{
          maxWidth: '500px',
          width: '100%',
        }}
      >
        <h1 className="pandora-title">Настройки профиля</h1>

        {message.text && (
          <div
            style={{
              background:
                message.type === 'error'
                  ? 'rgba(255, 77, 77, 0.1)'
                  : 'rgba(0, 240, 255, 0.1)',
              color:
                message.type === 'error'
                  ? '#ff4d4d'
                  : 'var(--neon-blue)',
              padding: '10px',
              borderRadius: '8px',
              marginBottom: '20px',
              border:
                message.type === 'error'
                  ? '1px solid #ff4d4d'
                  : '1px solid var(--neon-blue)',
            }}
          >
            {message.text}
          </div>
        )}

        <form
          onSubmit={handleSave}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}
        >
          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '8px',
                color: 'var(--text-muted)',
                fontSize: '14px',
              }}
            >
              Отображаемое имя
            </label>

            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="pandora-input"
              required
              maxLength={60}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '8px',
                color: 'var(--text-muted)',
                fontSize: '14px',
              }}
            >
              Юзернейм (@)
            </label>

            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="pandora-input"
              required
              maxLength={20}
            />

            <p
              style={{
                margin: '5px 0 0 0',
                fontSize: '12px',
                color: 'var(--text-muted)',
              }}
            >
              Ваша ссылка: .../user/{username || 'username'}
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="pandora-button"
            style={{
              marginTop: '10px',
            }}
          >
            {saving ? 'Сохранение...' : 'Сохранить изменения'}
          </button>
        </form>

        <div
          style={{
            marginTop: '30px',
            paddingTop: '20px',
            borderTop: '1px solid var(--border-glow)',
            textAlign: 'center',
          }}
        >
          <button
            onClick={handleSignOut}
            className="pandora-button"
            style={{
              width: '100%',
              padding: '12px',
              background: 'rgba(255, 77, 77, 0.1)',
              color: '#ff4d4d',
              border: '1px solid #ff4d4d',
              boxShadow: 'none',
            }}
          >
            Выйти из аккаунта
          </button>
        </div>
      </div>
    </div>
  )
}
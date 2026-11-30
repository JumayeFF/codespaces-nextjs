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
    const fetchProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/login'); return }
      setUser(user)

      const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      if (data) {
        setProfile(data)
        setDisplayName(data.display_name || '')
        setUsername(data.username || '')
      }
      setLoading(false)
    }
    fetchProfile()
  }, [router])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setMessage({ text: '', type: '' })

    // Простая валидация username (только латиница, цифры, нижнее подчеркивание)
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      setMessage({ text: 'Юзернейм должен быть от 3 до 20 символов (только латиница, цифры и _)', type: 'error' })
      setSaving(false)
      return
    }

    if (displayName.trim().length < 1) {
      setMessage({ text: 'Имя не может быть пустым', type: 'error' })
      setSaving(false)
      return
    }

    // Обновляем профиль в базе данных
    const { error } = await supabase
      .from('profiles')
      .update({ 
        display_name: displayName.trim(),
        username: username.toLowerCase()
      })
      .eq('id', user.id)

    if (error) {
      // Если ошибка UNIQUE (юзернейм занят) — показываем красивое сообщение
      if (error.code === '23505') {
        setMessage({ text: 'Этот юзернейм уже занят. Попробуйте другой.', type: 'error' })
      } else {
        setMessage({ text: 'Ошибка сохранения: ' + error.message, type: 'error' })
      }
    } else {
      setMessage({ text: 'Профиль успешно обновлен!', type: 'success' })
    }
    setSaving(false)
  }

  if (loading) return <div style={{ color: 'var(--neon-blue)', textAlign: 'center', marginTop: '20vh' }}>Загрузка...</div>

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '50px', paddingBottom: '50px' }}>
      
      <div style={{ position: 'absolute', top: '20px', left: '20px' }}>
        <Link href="/profile" style={{ color: 'var(--neon-blue)', textDecoration: 'none' }}>← Назад в профиль</Link>
      </div>

      <div className="pandora-card" style={{ maxWidth: '500px', width: '100%' }}>
        <h1 className="pandora-title">Настройки профиля</h1>
        
        {message.text && (
          <div style={{ 
            background: message.type === 'error' ? 'rgba(255, 77, 77, 0.1)' : 'rgba(0, 240, 255, 0.1)', 
            color: message.type === 'error' ? '#ff4d4d' : 'var(--neon-blue)', 
            padding: '10px', 
            borderRadius: '8px', 
            marginBottom: '20px',
            border: message.type === 'error' ? '1px solid #ff4d4d' : '1px solid var(--neon-blue)'
          }}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '14px' }}>Отображаемое имя (как в ленте)</label>
            <input 
              type="text" 
              value={displayName} 
              onChange={(e) => setDisplayName(e.target.value)} 
              className="pandora-input" 
              required 
              maxLength={60}
            />
            <p style={{ margin: '5px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>Например: «Султан Сулейман 👑»</p>
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '14px' }}>Юзернейм (@)</label>
            <input 
              type="text" 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
              className="pandora-input" 
              required 
              maxLength={20}
            />
            <p style={{ margin: '5px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>Ваша ссылка: .../user/{username || 'username'}</p>
          </div>

          <button type="submit" disabled={saving} className="pandora-button" style={{ marginTop: '10px' }}>
            {saving ? 'Сохранение...' : 'Сохранить изменения'}
          </button>
        </form>

        <div style={{ marginTop: '30px', textAlign: 'center' }}>
          <button onClick={async () => { await supabase.auth.signOut(); router.push('/login') }} style={{ background: 'none', border: 'none', color: '#ff4d4d', cursor: 'pointer', textDecoration: 'underline' }}>
            Выйти из аккаунта
          </button>
        </div>

      </div>
    </div>
  )
}
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Login() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleLogin = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    
    let emailToUse = identifier.trim()

    // Если пользователь ввел не email (нет символа @), значит это юзернейм
    if (!emailToUse.includes('@')) {
      // 1. Ищем профиль по username
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', emailToUse.toLowerCase())
        .single()

      // Если ошибка или профиль не найден - выводим детали
      if (profileError || !profile) {
        setError('Ошибка поиска: ' + (profileError?.message || 'пользователь не найден'))
        setLoading(false)
        return
      }

      // 2. Получаем email по id профиля через нашу SQL-функцию
      const { data: emailData, error: emailError } = await supabase.rpc('get_email_by_username', {
        p_username: emailToUse.toLowerCase()
      })

      if (emailError) {
        setError('Ошибка базы (функция): ' + emailError.message)
        setLoading(false)
        return
      }
      if (!emailData) {
        setError('Функция вернула пустоту. Проверь SQL.')
        setLoading(false)
        return
      }
      
      emailToUse = emailData
    }

    // 3. Пытаемся войти с полученным email
    const { error: authError } = await supabase.auth.signInWithPassword({ 
      email: emailToUse, 
      password 
    })
    
    if (authError) {
      setError(authError.message)
      setLoading(false)
    } else {
      router.push('/profile')
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div className="pandora-card">
        <h1 className="pandora-title">Вход</h1>
        {error && <div className="pandora-error">{error}</div>}
        
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <input 
            type="text" 
            placeholder="Email или @username" 
            value={identifier} 
            onChange={(e) => setIdentifier(e.target.value)} 
            className="pandora-input" 
            required 
          />
          <input 
            type="password" 
            placeholder="Пароль" 
            value={password} 
            onChange={(e) => setPassword(e.target.value)} 
            className="pandora-input" 
            required 
          />
          <button type="submit" disabled={loading} className="pandora-button">
            {loading ? 'Вход...' : 'Войти'}
          </button>
        </form>
        
        <p style={{ textAlign: 'center', marginTop: '20px', color: 'var(--text-muted)' }}>
          Нет аккаунта? <Link href="/register" className="pandora-link">Создать</Link>
        </p>
      </div>
    </div>
  )
}
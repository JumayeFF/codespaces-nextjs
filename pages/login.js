
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Image from 'next/image'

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

    // Если введён не email, ищем пользователя по username
    if (!emailToUse.includes('@')) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', emailToUse.toLowerCase())
        .single()

      if (profileError || !profile) {
        setError(
          'Ошибка поиска: ' +
          (profileError?.message || 'пользователь не найден')
        )
        setLoading(false)
        return
      }

      const { data: emailData, error: emailError } = await supabase.rpc(
        'get_email_by_username',
        {
          p_username: emailToUse.toLowerCase()
        }
      )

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

    // Авторизация через Supabase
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
    <div className="login-page">
      <div className="pandora-card login-card">

        <div className="login-logo">
  <Image
    src="/Neovoid/03_Orbit/Logo_On_Light.svg"
    alt="Neovoid"
    width={160}
    height={160}
    priority
    className="login-logo-light"
  />

  <Image
    src="/Neovoid/03_Orbit/Logo_On_Dark.svg"
    alt="Neovoid"
    width={160}
    height={160}
    priority
    className="login-logo-dark"
  />
</div>

        <h1 className="pandora-title">Вход</h1>

        {error && (
          <div className="pandora-error">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="login-form">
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

          <button
            type="submit"
            disabled={loading}
            className="pandora-button"
          >
            {loading ? 'Вход...' : 'Войти'}
          </button>
        </form>

        <p className="login-register-text">
          Нет аккаунта?{' '}
          <Link href="/register" className="pandora-link">
            Создать
          </Link>
        </p>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Register() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleRegister = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name } }
    })
    if (error) {
      setError(error.message)
      setLoading(false)
    } else {
      alert('Регистрация успешна! Теперь войдите.')
      router.push('/login')
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div className="pandora-card">
        <h1 className="pandora-title">Регистрация</h1>
        {error && <div className="pandora-error">{error}</div>}
        <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <input type="text" placeholder="Ваше имя" value={name} onChange={(e) => setName(e.target.value)} className="pandora-input" required />
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="pandora-input" required />
          <input type="password" placeholder="Пароль (мин. 6 символов)" value={password} onChange={(e) => setPassword(e.target.value)} className="pandora-input" required minLength={6} />
          <button type="submit" disabled={loading} className="pandora-button">{loading ? 'Создание...' : 'Зарегистрироваться'}</button>
        </form>
        <p style={{ textAlign: 'center', marginTop: '20px', color: 'var(--text-muted)' }}>
          Уже с нами? <Link href="/login" className="pandora-link">Войти</Link>
        </p>
      </div>
    </div>
  )
}
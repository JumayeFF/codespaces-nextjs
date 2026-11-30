import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export default function AdminPage() {
  const [userId, setUserId] = useState('')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [user, setUser] = useState(null)

  // Проверяем, залогинен ли кто-то при загрузке страницы
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user)
    })
  }, [])

  const loginAsAdmin = async () => {
    const { error } = await supabase.auth.signInWithPassword({
      email: 'test-b@example.com',
      password: 'Test123456!', 
    })
    if (error) {
      alert('Ошибка входа: ' + error.message)
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      setUser(user)
      alert('Вы вошли как админ!')
    }
  }

  const handleAdjust = async (e) => {
    e.preventDefault()
    setIsLoading(true)
    setMessage('Отправка...')

    const { data, error } = await supabase.rpc('admin_adjust_balance', {
      p_user_id: userId,
      p_amount: parseFloat(amount),
      p_reason: reason,
    })

    setIsLoading(false)

    if (error) {
      setMessage(`Ошибка: ${error.message}`)
    } else {
      setMessage(`Успех! Новый баланс: ${data.balance}`)
    }
  }

  return (
    <div style={{ maxWidth: '400px', margin: '50px auto', fontFamily: 'sans-serif' }}>
      <h1>Админка баланса</h1>
      
      {/* Индикатор статуса входа */}
      <div style={{ padding: '10px', marginBottom: '20px', background: user ? '#dcfce7' : '#fee2e2', borderRadius: '5px' }}>
        {user ? `Вы вошли как: ${user.email}` : 'Вы не авторизованы (нажмите кнопку ниже)'}
      </div>

      <div style={{ marginBottom: '15px' }}>
        <label style={{ display: 'block', marginBottom: '5px' }}>UUID Пользователя</label>
        <input type="text" value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="например, 1c6c3de2-..." style={{ width: '100%', padding: '8px' }} />
      </div>

      <div style={{ marginBottom: '15px' }}>
        <label style={{ display: 'block', marginBottom: '5px' }}>Сумма</label>
        <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" style={{ width: '100%', padding: '8px' }} />
      </div>

      <div style={{ marginBottom: '15px' }}>
        <label style={{ display: 'block', marginBottom: '5px' }}>Причина</label>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="тестовое начисление" style={{ width: '100%', padding: '8px' }} />
      </div>

      <button onClick={handleAdjust} disabled={isLoading} style={{ width: '100%', padding: '10px', cursor: 'pointer' }}>
        {isLoading ? 'Загрузка...' : 'Изменить баланс'}
      </button>

      {message && <p style={{ marginTop: '20px', color: message.includes('Ошибка') ? 'red' : 'green' }}>{message}</p>}

      <button onClick={loginAsAdmin} style={{ width: '100%', padding: '10px', marginTop: '20px', background: '#333', color: 'white', cursor: 'pointer', border: 'none', borderRadius: '4px' }}>
        Войти как админ (test-b)
      </button>
    </div>
  )
}
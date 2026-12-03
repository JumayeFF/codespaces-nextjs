
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

const formatDate = (value) => {
  if (!value) return 'Нет данных'

  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatMoney = (value) => {
  return `${Number(value || 0).toLocaleString('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} TMT`
}

const getInitials = (name) => {
  if (!name) return 'U'

  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

const ROLE_OPTIONS = [
  {
    key: 'admin',
    label: 'Administrator',
    description: 'Полный доступ к администрированию',
  },
  {
    key: 'moderator',
    label: 'Moderator',
    description: 'Модерация платформы',
  },
  {
    key: 'creator',
    label: 'Creator',
    description: 'Создание контента',
  },
  {
    key: 'user',
    label: 'User',
    description: 'Стандартная роль пользователя',
  },
]

export default function AdminPage() {
  const [user, setUser] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [accessLoading, setAccessLoading] = useState(true)

  const [activeTab, setActiveTab] = useState('overview')

  const [users, setUsers] = useState([])
  const [applications, setApplications] = useState([])

  const [usersLoading, setUsersLoading] = useState(false)
  const [applicationsLoading, setApplicationsLoading] = useState(false)
  const [roleUpdating, setRoleUpdating] = useState('')
  const [search, setSearch] = useState('')
  const [selectedUser, setSelectedUser] = useState(null)
  const [selectedApplication, setSelectedApplication] = useState(null)

  const [reviewDecision, setReviewDecision] = useState('')
  const [reviewReason, setReviewReason] = useState('')
  const [reviewLoading, setReviewLoading] = useState(false)

  const [walletId, setWalletId] = useState('')
  const [direction, setDirection] = useState('credit')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [financeLoading, setFinanceLoading] = useState(false)

  const [notice, setNotice] = useState({
    type: '',
    text: '',
  })

  // Проверка авторизации и административных прав
  useEffect(() => {
    let mounted = true

    const checkAccess = async (sessionUser = null) => {
      if (!mounted) return

      let currentUser = sessionUser

      if (!currentUser) {
        const { data, error } = await supabase.auth.getUser()

        if (error) {
          console.error('Auth error:', error)
        }

        currentUser = data?.user || null
      }

      if (!mounted) return

      setUser(currentUser)

      if (!currentUser) {
        setIsAdmin(false)
        setAccessLoading(false)
        return
      }

      const { data, error } = await supabase.rpc('is_admin')

      if (!mounted) return

      if (error) {
        console.error('Admin check error:', error)
        setIsAdmin(false)
      } else {
        setIsAdmin(data === true)
      }

      setAccessLoading(false)
    }

    checkAccess()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccessLoading(true)
      checkAccess(session?.user || null)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Загрузка пользователей
  const loadUsers = useCallback(async (query = '') => {
    setUsersLoading(true)

    const { data, error } = await supabase.rpc('admin_get_users', {
      p_search: query.trim() || null,
      p_limit: 100,
      p_offset: 0,
    })

    if (error) {
      console.error('Users loading error:', error)
      setNotice({
        type: 'error',
        text: `Не удалось загрузить пользователей: ${error.message}`,
      })
    } else {
      setUsers(data || [])
    }

    setUsersLoading(false)
  }, [])

  // Загрузка заявок
  const loadApplications = useCallback(async () => {
    setApplicationsLoading(true)

    const { data, error } = await supabase.rpc(
      'admin_get_creator_applications'
    )

    if (error) {
      console.error('Applications loading error:', error)
      setNotice({
        type: 'error',
        text: `Не удалось загрузить заявки: ${error.message}`,
      })
    } else {
      setApplications(data || [])
    }

    setApplicationsLoading(false)
  }, [])

  // Первоначальная загрузка данных
  useEffect(() => {
    if (!isAdmin) return

    loadUsers()
    loadApplications()
  }, [isAdmin, loadUsers, loadApplications])

  // Поиск пользователей с небольшой задержкой
  useEffect(() => {
    if (!isAdmin) return

    const timeout = setTimeout(() => {
      loadUsers(search)
    }, 350)

    return () => clearTimeout(timeout)
  }, [search, isAdmin, loadUsers])

  // Обновление всех данных
  const refreshData = async () => {
    setNotice({ type: '', text: '' })

    await Promise.all([
      loadUsers(search),
      loadApplications(),
    ])
  }

  // Одобрение или отклонение заявки
  const openReviewModal = (application, decision) => {
    setSelectedApplication(application)
    setReviewDecision(decision)
    setReviewReason('')
  }

  const closeReviewModal = () => {
    if (reviewLoading) return

    setSelectedApplication(null)
    setReviewDecision('')
    setReviewReason('')
  }

  const handleReviewApplication = async () => {
    if (!selectedApplication || !reviewDecision) return

    setReviewLoading(true)
    setNotice({ type: '', text: '' })

    const { data, error } = await supabase.rpc(
      'admin_review_creator_application',
      {
        p_creator_profile_id: selectedApplication.creator_profile_id,
        p_decision: reviewDecision,
        p_reason: reviewReason.trim() || null,
      }
    )

    setReviewLoading(false)

    if (error) {
      setNotice({
        type: 'error',
        text: `Ошибка обработки заявки: ${error.message}`,
      })
      return
    }

    setApplications((previous) =>
      previous.filter(
        (item) =>
          item.creator_profile_id !== selectedApplication.creator_profile_id
      )
    )

    setSelectedApplication(null)
    setReviewDecision('')
    setReviewReason('')

    setNotice({
      type: 'success',
      text: reviewDecision === 'approved'
        ? `Автор ${data?.creator_name || ''} одобрен. Монетизация включена.`
        : `Заявка ${data?.creator_name || ''} отклонена.`,
    })

    loadUsers(search)
  }

  // Открыть пользователя
  const openUserDetails = (item) => {
    setSelectedUser(item)
  }
  // Изменение роли пользователя

const handleRoleChange = async (roleKey, enabled) => {
  if (!selectedUser || roleUpdating) return

  // Базовую роль user нельзя снять
  if (roleKey === 'user' && !enabled) {
    setNotice({
      type: 'error',
      text: 'Базовую роль пользователя нельзя снять.',
    })
    return
  }

  // Нельзя снять собственную роль администратора
  if (
    selectedUser.profile_id === user.id &&
    roleKey === 'admin' &&
    !enabled
  ) {
    setNotice({
      type: 'error',
      text: 'Нельзя снять собственную роль администратора.',
    })
    return
  }

  const userId = selectedUser.profile_id

  setRoleUpdating(roleKey)
  setNotice({ type: '', text: '' })

  try {
    const { data, error } = await supabase.rpc(
      'admin_update_user_role',
      {
        p_user_id: userId,
        p_role_key: roleKey,
        p_enabled: enabled,
      }
    )

    if (error) {
      console.error('Role update error:', error)
      setNotice({
        type: 'error',
        text: `Не удалось изменить роль: ${error.message}`,
      })
      return
    }

    if (!data?.success) {
      setNotice({
        type: 'error',
        text: 'Сервер не подтвердил изменение роли.',
      })
      return
    }

    const updatedRoles = enabled
      ? [...new Set([...(selectedUser.roles || []), roleKey])]
      : (selectedUser.roles || []).filter(
          (role) => role !== roleKey
        )

    const updatedUser = {
      ...selectedUser,
      roles: updatedRoles,
    }

    setSelectedUser(updatedUser)

    setUsers((previous) =>
      previous.map((item) =>
        item.profile_id === userId
          ? { ...item, roles: updatedRoles }
          : item
      )
    )

    setNotice({
      type: 'success',
      text: enabled
        ? `Роль ${roleKey} успешно назначена.`
        : `Роль ${roleKey} успешно снята.`,
    })
  } catch (error) {
    console.error('Role update exception:', error)

    setNotice({
      type: 'error',
      text: 'Произошла непредвиденная ошибка при изменении роли.',
    })
  } finally {
    setRoleUpdating('')
  }
}

  // Перейти к корректировке кошелька выбранного пользователя
  const openUserWallet = (item) => {
    if (!item.wallet_id) {
      setNotice({
        type: 'error',
        text: 'У этого пользователя пока нет кошелька.',
      })
      return
    }

    setWalletId(item.wallet_id)
    setSelectedUser(null)
    setActiveTab('finance')
  }

  // Изменение баланса
  const handleAdjustBalance = async (event) => {
    event.preventDefault()

    if (!walletId.trim()) {
      setNotice({ type: 'error', text: 'Укажите UUID кошелька.' })
      return
    }

    const numericAmount = Number(amount)

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setNotice({ type: 'error', text: 'Введите корректную сумму.' })
      return
    }

    if (reason.trim().length < 3) {
      setNotice({
        type: 'error',
        text: 'Причина должна содержать минимум 3 символа.',
      })
      return
    }

    setFinanceLoading(true)
    setNotice({ type: '', text: '' })

    let requestId

    try {
      requestId = window.crypto.randomUUID()
    } catch {
      setFinanceLoading(false)
      setNotice({
        type: 'error',
        text: 'Браузер не поддерживает безопасную генерацию ID запроса.',
      })
      return
    }

    const { data, error } = await supabase.rpc(
      'admin_adjust_wallet_balance',
      {
        p_wallet_id: walletId.trim(),
        p_direction: direction,
        p_amount: numericAmount,
        p_reason: reason.trim(),
        p_request_id: requestId,
      }
    )

    setFinanceLoading(false)

    if (error) {
      setNotice({
        type: 'error',
        text: `Ошибка операции: ${error.message}`,
      })
      return
    }

    const result = Array.isArray(data) ? data[0] : data

    setNotice({
      type: 'success',
      text: `Операция выполнена. Новый баланс: ${formatMoney(result?.new_balance)}`,
    })

    setAmount('')
    setReason('')

    loadUsers(search)
  }

  // Экран загрузки
  if (accessLoading) {
    return (
      <div className="admin-screen-loading">
        <div className="admin-spinner" />
        <p>Проверка доступа...</p>
      </div>
    )
  }

  // Не авторизован
  if (!user) {
    return (
      <div className="admin-access-page">
        <div className="admin-access-card">
          <div className="admin-access-icon">
            <span className="material-symbols-outlined">lock</span>
          </div>
          <h1>Требуется авторизация</h1>
          <p>Войдите в свой аккаунт NEOVOID, чтобы продолжить.</p>
          <a href="/login" className="admin-primary-button">
            Перейти ко входу
          </a>
        </div>
      </div>
    )
  }

  // Нет административных прав
  if (!isAdmin) {
    return (
      <div className="admin-access-page">
        <div className="admin-access-card">
          <div className="admin-access-icon admin-access-denied">
            <span className="material-symbols-outlined">gpp_bad</span>
          </div>
          <h1>Доступ запрещён</h1>
          <p>
            У вашей учётной записи нет прав администратора NEOVOID.
          </p>
          <a href="/" className="admin-primary-button">
            На главную
          </a>
        </div>
      </div>
    )
  }

  const pendingCount = applications.length
  const verifiedCount = users.filter(
    (item) => item.creator_status === 'verified'
  ).length
  const totalBalance = users.reduce(
    (sum, item) => sum + Number(item.wallet_balance || 0),
    0
  )

  const navigation = [
    { id: 'overview', label: 'Обзор', icon: 'grid_view' },
    { id: 'applications', label: 'Заявки авторов', icon: 'verified_user', count: pendingCount },
    { id: 'users', label: 'Пользователи', icon: 'group' },
    { id: 'finance', label: 'Финансы', icon: 'account_balance_wallet' },
  ]

  return (
    <div className="admin-page">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <div className="admin-brand-symbol">N</div>
          <div>
            <strong>NEOVOID</strong>
            <span>ADMIN PANEL</span>
          </div>
        </div>

        <div className="admin-nav-label">УПРАВЛЕНИЕ</div>

        <nav className="admin-navigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <span className="material-symbols-outlined">
                {item.icon}
              </span>

              <span>{item.label}</span>

              {item.count > 0 && (
                <span className="admin-nav-count">{item.count}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-user">
            <div className="admin-sidebar-avatar">
              {getInitials(user.email)}
            </div>
            <div className="admin-sidebar-user-info">
              <strong>Администратор</strong>
              <span>{user.email}</span>
            </div>
          </div>

          <a href="/" className="admin-back-link">
            <span className="material-symbols-outlined">arrow_back</span>
            Вернуться на сайт
          </a>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <div className="admin-breadcrumb">
              NEOVOID <span>/</span> ADMIN
            </div>
            <h1>
              {navigation.find((item) => item.id === activeTab)?.label}
            </h1>
          </div>

          <button
            type="button"
            className="admin-refresh-button"
            onClick={refreshData}
            title="Обновить данные"
          >
            <span className="material-symbols-outlined">refresh</span>
            Обновить
          </button>
        </header>

        {notice.text && (
          <div className={`admin-notice ${notice.type}`}>
            <span className="material-symbols-outlined">
              {notice.type === 'error' ? 'error' : 'check_circle'}
            </span>
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice({ type: '', text: '' })}
              aria-label="Закрыть"
            >
              ×
            </button>
          </div>
        )}

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <section className="admin-content">
            <div className="admin-welcome">
              <div>
                <span className="admin-eyebrow">CONTROL CENTER</span>
                <h2>Добро пожаловать в NEOVOID</h2>
                <p>
                  Управление пользователями, заявками авторов и финансовыми операциями.
                </p>
              </div>
              <div className="admin-welcome-icon">
                <span className="material-symbols-outlined">monitoring</span>
              </div>
            </div>

            <div className="admin-stats-grid">
              <div className="admin-stat-card">
                <div className="admin-stat-top">
                  <span>Пользователи</span>
                  <span className="material-symbols-outlined">group</span>
                </div>
                <strong>{users.length}</strong>
                <small>Загружено записей</small>
              </div>

              <div className="admin-stat-card">
                <div className="admin-stat-top">
                  <span>Заявки на проверке</span>
                  <span className="material-symbols-outlined">pending_actions</span>
                </div>
                <strong>{pendingCount}</strong>
                <small>Ожидают решения</small>
              </div>

              <div className="admin-stat-card">
                <div className="admin-stat-top">
                  <span>Подтверждённые авторы</span>
                  <span className="material-symbols-outlined">verified</span>
                </div>
                <strong>{verifiedCount}</strong>
                <small>Среди загруженных пользователей</small>
              </div>

              <div className="admin-stat-card">
                <div className="admin-stat-top">
                  <span>Баланс кошельков</span>
                  <span className="material-symbols-outlined">account_balance_wallet</span>
                </div>
                <strong>{formatMoney(totalBalance)}</strong>
                <small>Сумма по загруженным пользователям</small>
              </div>
            </div>

            <div className="admin-section-card">
              <div className="admin-section-heading">
                <div>
                  <h3>Ожидающие заявки</h3>
                  <p>Заявки пользователей на подключение монетизации</p>
                </div>
                <button
                  type="button"
                  className="admin-text-button"
                  onClick={() => setActiveTab('applications')}
                >
                  Все заявки
                  <span className="material-symbols-outlined">arrow_forward</span>
                </button>
              </div>

              {applicationsLoading ? (
                <div className="admin-empty">Загрузка заявок...</div>
              ) : applications.length === 0 ? (
                <div className="admin-empty">
                  <span className="material-symbols-outlined">task_alt</span>
                  <strong>Новых заявок нет</strong>
                  <p>Здесь появятся заявки на монетизацию.</p>
                </div>
              ) : (
                <div className="admin-application-list">
                  {applications.slice(0, 4).map((application) => (
                    <div className="admin-application-row" key={application.creator_profile_id}>
                      <div className="admin-user-avatar">
                        {application.avatar_url ? (
                          <img src={application.avatar_url} alt="" />
                        ) : (
                          getInitials(application.display_name || application.creator_name)
                        )}
                      </div>

                      <div className="admin-application-info">
                        <strong>{application.creator_name}</strong>
                        <span>
                          @{application.username || 'без username'} · {application.category}
                        </span>
                      </div>

                      <button
                        type="button"
                        className="admin-secondary-button"
                        onClick={() => setActiveTab('applications')}
                      >
                        Рассмотреть
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* APPLICATIONS */}
        {activeTab === 'applications' && (
          <section className="admin-content">
            <div className="admin-page-intro">
              <div>
                <h2>Заявки авторов</h2>
                <p>
                  Проверяйте информацию пользователей перед включением монетизации.
                </p>
              </div>
              <span className="admin-total-badge">
                {pendingCount} ожидают
              </span>
            </div>

            {applicationsLoading ? (
              <div className="admin-loading-box">
                <div className="admin-spinner" />
                Загрузка заявок...
              </div>
            ) : applications.length === 0 ? (
              <div className="admin-section-card">
                <div className="admin-empty">
                  <span className="material-symbols-outlined">verified</span>
                  <strong>Все заявки рассмотрены</strong>
                  <p>Новых заявок на данный момент нет.</p>
                </div>
              </div>
            ) : (
              <div className="admin-applications-grid">
                {applications.map((application) => (
                  <article
                    className="admin-application-card"
                    key={application.creator_profile_id}
                  >
                    <div className="admin-application-card-top">
                      <span className="admin-pending-label">
                        <span />
                        На проверке
                      </span>
                      <span className="admin-application-date">
                        {formatDate(application.application_created_at)}
                      </span>
                    </div>

                    <div className="admin-creator-heading">
                      <div className="admin-user-avatar large">
                        {application.avatar_url ? (
                          <img src={application.avatar_url} alt="" />
                        ) : (
                          getInitials(application.display_name || application.creator_name)
                        )}
                      </div>

                      <div>
                        <h3>{application.creator_name}</h3>
                        <span>
                          @{application.username || 'без username'}
                        </span>
                      </div>
                    </div>

                    <div className="admin-application-category">
                      {application.category || 'Категория не указана'}
                    </div>

                    {application.specialization && (
                      <div className="admin-application-field">
                        <span>Специализация</span>
                        <p>{application.specialization}</p>
                      </div>
                    )}

                    {application.description && (
                      <div className="admin-application-field">
                        <span>Описание</span>
                        <p>{application.description}</p>
                      </div>
                    )}

                    {application.portfolio_url && (
                      <div className="admin-application-field">
                        <span>Портфолио</span>
                        <a
                          href={application.portfolio_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Открыть портфолио
                          <span className="material-symbols-outlined">open_in_new</span>
                        </a>
                      </div>
                    )}

                    {application.social_links &&
                      Object.keys(application.social_links).length > 0 && (
                        <div className="admin-application-field">
                          <span>Социальные сети</span>
                          <div className="admin-social-links">
                            {Object.entries(application.social_links).map(([key, value]) => (
                              value && (
                                <a
                                  key={key}
                                  href={String(value).startsWith('http') ? value : `https://${value}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {key}
                                </a>
                              )
                            ))}
                          </div>
                        </div>
                      )}

                    <div className="admin-application-actions">
                      <button
                        type="button"
                        className="admin-reject-button"
                        onClick={() => openReviewModal(application, 'rejected')}
                      >
                        Отклонить
                      </button>
                      <button
                        type="button"
                        className="admin-approve-button"
                        onClick={() => openReviewModal(application, 'approved')}
                      >
                        <span className="material-symbols-outlined">verified</span>
                        Одобрить
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* USERS */}
        {activeTab === 'users' && (
          <section className="admin-content">
            <div className="admin-page-intro">
              <div>
                <h2>Пользователи</h2>
                <p>Поиск и просмотр информации об аккаунтах NEOVOID.</p>
              </div>
              <span className="admin-total-badge">
                {users.length} загружено
              </span>
            </div>

            <div className="admin-search-box">
              <span className="material-symbols-outlined">search</span>
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Поиск по username, имени или UUID..."
              />
              {search && (
                <button type="button" onClick={() => setSearch('')}>
                  ×
                </button>
              )}
            </div>

            <div className="admin-section-card admin-users-card">
              {usersLoading ? (
                <div className="admin-loading-box">
                  <div className="admin-spinner" />
                  Загрузка пользователей...
                </div>
              ) : users.length === 0 ? (
                <div className="admin-empty">
                  <span className="material-symbols-outlined">person_search</span>
                  <strong>Пользователи не найдены</strong>
                  <p>Попробуйте изменить поисковый запрос.</p>
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-users-table">
                    <thead>
                      <tr>
                        <th>Пользователь</th>
                        <th>Роль</th>
                        <th>Баланс</th>
                        <th>Автор</th>
                        <th>Последняя активность</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((item) => (
                        <tr key={item.profile_id}>
                          <td>
                            <div className="admin-table-user">
                              <div className="admin-user-avatar">
                                {item.avatar_url ? (
                                  <img src={item.avatar_url} alt="" />
                                ) : (
                                  getInitials(item.display_name)
                                )}
                              </div>
                              <div>
                                <strong>{item.display_name || 'Без имени'}</strong>
                                <span>@{item.username || 'без username'}</span>
                              </div>
                            </div>
                          </td>

                          <td>
                            <div className="admin-role-list">
                              {(item.roles || []).map((role) => (
                                <span
                                  className={`admin-role-badge ${role === 'admin' ? 'admin' : ''}`}
                                  key={role}
                                >
                                  {role}
                                </span>
                              ))}
                            </div>
                          </td>

                          <td className="admin-money-cell">
                            {formatMoney(item.wallet_balance)}
                          </td>

                          <td>
                            {item.creator_status === 'verified' ? (
                              <span className="admin-status verified">Подтверждён</span>
                            ) : item.creator_status === 'pending' ? (
                              <span className="admin-status pending">На проверке</span>
                            ) : item.creator_status === 'rejected' ? (
                              <span className="admin-status rejected">Отклонён</span>
                            ) : (
                              <span className="admin-status neutral">Нет заявки</span>
                            )}
                          </td>

                          <td className="admin-date-cell">
                            {formatDate(item.last_seen)}
                          </td>

                          <td>
                            <button
                              type="button"
                              className="admin-icon-button"
                              title="Подробнее"
                              onClick={() => openUserDetails(item)}
                            >
                              <span className="material-symbols-outlined">arrow_forward</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* FINANCE */}
        {activeTab === 'finance' && (
          <section className="admin-content">
            <div className="admin-page-intro">
              <div>
                <h2>Управление балансом</h2>
                <p>
                  Ручное начисление или списание средств с кошелька пользователя.
                </p>
              </div>
            </div>

            <div className="admin-finance-layout">
              <div className="admin-section-card admin-finance-card">
                <div className="admin-section-heading">
                  <div>
                    <h3>Корректировка кошелька</h3>
                    <p>Все операции записываются в финансовый журнал.</p>
                  </div>
                  <span className="material-symbols-outlined">account_balance_wallet</span>
                </div>

                <form onSubmit={handleAdjustBalance} className="admin-finance-form">
                  <label>
                    UUID кошелька
                    <input
                      type="text"
                      value={walletId}
                      onChange={(event) => setWalletId(event.target.value)}
                      placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      required
                    />
                  </label>

                  <label>
                    Тип операции
                    <select
                      value={direction}
                      onChange={(event) => setDirection(event.target.value)}
                    >
                      <option value="credit">Начисление средств</option>
                      <option value="debit">Списание средств</option>
                    </select>
                  </label>

                  <label>
                    Сумма (TMT)
                    <input
                      type="number"
                      min="0.00000001"
                      step="0.00000001"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder="Например, 100"
                      required
                    />
                  </label>

                  <label>
                    Причина операции
                    <textarea
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Укажите причину корректировки..."
                      maxLength={500}
                      rows={4}
                      required
                    />
                  </label>

                  <button
                    type="submit"
                    className="admin-approve-button admin-finance-submit"
                    disabled={financeLoading}
                  >
                    {financeLoading ? 'Обработка...' : 'Выполнить операцию'}
                  </button>
                </form>
              </div>

              <div className="admin-finance-warning">
                <span className="material-symbols-outlined">info</span>
                <h3>Важно</h3>
                <p>
                  Каждая операция выполняется через защищённую RPC-функцию.
                  Баланс, транзакция, ledger и журнал администратора обновляются
                  в рамках одной операции.
                </p>
                <p>
                  Перед подтверждением всегда проверяйте UUID кошелька,
                  направление и сумму.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* APPLICATION REVIEW MODAL */}
      {selectedApplication && (
        <div className="admin-modal-overlay" onMouseDown={closeReviewModal}>
          <div
            className="admin-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="admin-modal-close"
              onClick={closeReviewModal}
              disabled={reviewLoading}
            >
              ×
            </button>

            <div className={`admin-modal-icon ${reviewDecision}`}>
              <span className="material-symbols-outlined">
                {reviewDecision === 'approved' ? 'verified' : 'block'}
              </span>
            </div>

            <h2>
              {reviewDecision === 'approved'
                ? 'Одобрить заявку?'
                : 'Отклонить заявку?'}
            </h2>

            <p className="admin-modal-description">
              {reviewDecision === 'approved'
                ? `Вы подтверждаете автора «${selectedApplication.creator_name}» и включаете ему монетизацию.`
                : `Заявка автора «${selectedApplication.creator_name}» будет отклонена.`}
            </p>

            <label className="admin-modal-label">
              Комментарий
              <textarea
                value={reviewReason}
                onChange={(event) => setReviewReason(event.target.value)}
                placeholder={
                  reviewDecision === 'approved'
                    ? 'Комментарий администратора (необязательно)'
                    : 'Причина отклонения (необязательно)'
                }
                maxLength={500}
                rows={3}
                disabled={reviewLoading}
              />
            </label>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-secondary-button"
                onClick={closeReviewModal}
                disabled={reviewLoading}
              >
                Отмена
              </button>

              <button
                type="button"
                className={
                  reviewDecision === 'approved'
                    ? 'admin-approve-button'
                    : 'admin-reject-button'
                }
                onClick={handleReviewApplication}
                disabled={reviewLoading}
              >
                {reviewLoading
                  ? 'Обработка...'
                  : reviewDecision === 'approved'
                    ? 'Подтвердить автора'
                    : 'Отклонить заявку'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* USER DETAILS MODAL */}
      {selectedUser && (
        <div
          className="admin-modal-overlay"
          onMouseDown={() => setSelectedUser(null)}
        >
          <div
            className="admin-modal admin-user-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="admin-modal-close"
              onClick={() => setSelectedUser(null)}
            >
              ×
            </button>

            <div className="admin-user-modal-heading">
              <div className="admin-user-avatar profile">
                {selectedUser.avatar_url ? (
                  <img src={selectedUser.avatar_url} alt="" />
                ) : (
                  getInitials(selectedUser.display_name)
                )}
              </div>
              <div>
                <h2>{selectedUser.display_name || 'Без имени'}</h2>
                <span>@{selectedUser.username || 'без username'}</span>
              </div>
            </div>

              <div className="admin-detail-list">
                <div>
                  <span>UUID пользователя</span>
                  <strong>{selectedUser.profile_id}</strong>
                </div>
                <div>
                  <span>Страна</span>
                  <strong>{selectedUser.country || 'Не указана'}</strong>
                </div>
                <div>
                  <span>Дата регистрации</span>
                  <strong>{formatDate(selectedUser.profile_created_at)}</strong>
                </div>
                <div>
                  <span>Последняя активность</span>
                  <strong>{formatDate(selectedUser.last_seen)}</strong>
                </div>
                <div>
                  <span>Роли</span>
                  <strong>{(selectedUser.roles || []).join(', ') || 'Нет ролей'}</strong>
                </div>
                <div>
                  <span>Баланс</span>
                  <strong>{formatMoney(selectedUser.wallet_balance)}</strong>
                </div>
                <div>
                  <span>Статус кошелька</span>
                  <strong>{selectedUser.wallet_status || 'Нет кошелька'}</strong>
                </div>
                <div>
                  <span>UUID кошелька</span>
                  <strong>{selectedUser.wallet_id || 'Нет кошелька'}</strong>
                </div>
                <div>
                  <span>Профиль автора</span>
                  <strong>{selectedUser.creator_name || 'Не создан'}</strong>
                </div>
                <div>
                  <span>Монетизация</span>
                  <strong>
                    {selectedUser.monetization_enabled ? 'Включена' : 'Выключена'}
                  </strong>
                </div>
              </div>
               
{/* ROLE MANAGEMENT */}
<div className="admin-role-management">
  <div className="admin-role-management-heading">
    <h3>Управление ролями</h3>
    <p>Назначение и снятие прав аккаунта</p>
  </div>

  <div className="admin-role-management-list">
    {ROLE_OPTIONS.map((role) => {
      const isEnabled = (selectedUser.roles || []).includes(role.key)
      const isUpdating = roleUpdating === role.key

      const isBaseRole = role.key === 'user'
      const isOwnAdminRole =
        selectedUser.profile_id === user.id &&
        role.key === 'admin'

      const isProtectedRole = isBaseRole && isEnabled

      return (
        <div
          className="admin-role-management-item"
          key={role.key}
        >
          <div className="admin-role-management-info">
            <div className="admin-role-management-title">
              <strong>{role.label}</strong>

              {isEnabled && (
                <span className="admin-role-active">
                  Активна
                </span>
              )}
            </div>

            <span>{role.description}</span>
          </div>

          <button
            type="button"
            className={
              isEnabled
                ? 'admin-role-toggle enabled'
                : 'admin-role-toggle'
            }
            onClick={() => handleRoleChange(role.key, !isEnabled)}
            disabled={
              Boolean(roleUpdating) ||
              isOwnAdminRole ||
              isProtectedRole
            }
            title={
              isOwnAdminRole
                ? 'Нельзя снять собственную роль администратора'
                : isProtectedRole
                  ? 'Базовая роль обязательна'
                  : ''
            }
          >
            {isUpdating
              ? 'Сохранение...'
              : isProtectedRole
                ? 'Обязательная'
                : isEnabled
                  ? 'Снять'
                  : 'Выдать'}
          </button>
        </div>
      )
    })}
  </div>
</div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-secondary-button"
                onClick={() => setSelectedUser(null)}
              >
                Закрыть
              </button>

              <button
                type="button"
                className="admin-approve-button"
                onClick={() => openUserWallet(selectedUser)}
                disabled={!selectedUser.wallet_id}
              >
                Управлять балансом
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

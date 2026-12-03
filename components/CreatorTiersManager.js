
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

const EMPTY_FORM = {
  tier_name: '',
  monthly_price: '',
  benefits: '',
}

export default function CreatorTiersManager({ creatorId }) {
  const [tiers, setTiers] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingTier, setEditingTier] = useState(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)

  const [message, setMessage] = useState({
    text: '',
    type: '',
  })

  const loadTiers = useCallback(async () => {
    if (!creatorId) return

    setLoading(true)

    try {
      const { data, error } = await supabase
        .from('creator_membership_tiers')
        .select('*')
        .eq('creator_id', creatorId)
        .order('sort_order', { ascending: true })

      if (error) throw error

      setTiers(data || [])
    } catch (error) {
      console.error('Ошибка загрузки тарифов:', error)

      setMessage({
        text: 'Не удалось загрузить тарифы: ' + error.message,
        type: 'error',
      })
    } finally {
      setLoading(false)
    }
  }, [creatorId])

  useEffect(() => {
    loadTiers()
  }, [loadTiers])

  const resetForm = () => {
    setForm(EMPTY_FORM)
    setEditingTier(null)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const name = form.tier_name.trim()
    const price = Number(form.monthly_price)

    const benefits = form.benefits
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean)

    if (name.length < 2 || name.length > 60) {
      setMessage({
        text: 'Название должно содержать от 2 до 60 символов.',
        type: 'error',
      })
      return
    }

    if (!Number.isFinite(price) || price < 0) {
      setMessage({
        text: 'Цена не может быть отрицательной.',
        type: 'error',
      })
      return
    }

    if (benefits.length === 0) {
      setMessage({
        text: 'Добавьте хотя бы одно преимущество тарифа.',
        type: 'error',
      })
      return
    }

    setSaving(true)
    setMessage({ text: '', type: '' })

    try {
      const tierData = {
        tier_name: name,
        monthly_price: price,
        description: '',
        benefits,
        updated_at: new Date().toISOString(),
      }

      if (editingTier) {
        const { error } = await supabase
          .from('creator_membership_tiers')
          .update(tierData)
          .eq('id', editingTier.id)
          .eq('creator_id', creatorId)

        if (error) throw error

        setMessage({
          text: 'Тариф успешно обновлён.',
          type: 'success',
        })
      } else {
        const maxOrder = tiers.reduce(
          (max, tier) => Math.max(
            max,
            Number(tier.sort_order) || 0
          ),
          0
        )

        const { error } = await supabase
          .from('creator_membership_tiers')
          .insert({
            creator_id: creatorId,
            ...tierData,
            sort_order: maxOrder + 1,
            status: 'active',
          })

        if (error) throw error

        setMessage({
          text: price === 0
            ? 'Бесплатный тариф успешно создан.'
            : 'Новый тариф успешно создан.',
          type: 'success',
        })
      }

      resetForm()
      await loadTiers()
    } catch (error) {
      console.error('Ошибка сохранения тарифа:', error)

      setMessage({
        text: 'Не удалось сохранить тариф: ' + error.message,
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const startEditing = (tier) => {
    setEditingTier(tier)

    setForm({
      tier_name: tier.tier_name || '',
      monthly_price: String(tier.monthly_price ?? ''),
      benefits: Array.isArray(tier.benefits)
        ? tier.benefits.join('\n')
        : '',
    })

    setMessage({ text: '', type: '' })

    document.getElementById('creator-tier-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
  }

  const changeTierStatus = async (tier) => {
    const nextStatus =
      tier.status === 'archived' ? 'active' : 'archived'

    const confirmation =
      nextStatus === 'archived'
        ? 'Переместить тариф в архив? Он перестанет предлагаться новым подписчикам. Существующие подписки и публикации сохранятся.'
        : 'Восстановить тариф? Он снова станет доступен для новых подписчиков.'

    if (!window.confirm(confirmation)) return

    setUpdatingId(tier.id)
    setMessage({ text: '', type: '' })

    try {
      const { error } = await supabase
        .from('creator_membership_tiers')
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', tier.id)
        .eq('creator_id', creatorId)

      if (error) throw error

      setMessage({
        text: nextStatus === 'archived'
          ? 'Тариф перемещён в архив.'
          : 'Тариф восстановлен.',
        type: 'success',
      })

      await loadTiers()
    } catch (error) {
      console.error('Ошибка изменения тарифа:', error)

      setMessage({
        text: 'Не удалось изменить тариф: ' + error.message,
        type: 'error',
      })
    } finally {
      setUpdatingId(null)
    }
  }

  // Уровни определяются по цене: от дешёвого к дорогому
  const activeTiers = tiers
    .filter((tier) => tier.status === 'active')
    .sort((a, b) => {
      const priceDifference =
        Number(a.monthly_price) - Number(b.monthly_price)

      if (priceDifference !== 0) {
        return priceDifference
      }

      return (
        (Number(a.sort_order) || 0) -
        (Number(b.sort_order) || 0)
      )
    })

  const archivedTiers = tiers.filter(
    (tier) => tier.status !== 'active'
  )

  return (
    <section className="creator-tiers-manager">

      <div className="creator-tiers-heading">
        <div>
          <h3>Тарифы подписки</h3>
          <p>
            Создавайте бесплатные и платные уровни подписки
            и определяйте, что получат ваши подписчики.
          </p>
        </div>
      </div>

      {message.text && (
        <div className={`profile-message ${message.type}`}>
          {message.text}
        </div>
      )}

      <form
        id="creator-tier-form"
        className="creator-tier-form"
        onSubmit={handleSubmit}
      >
        <div className="creator-tier-form-heading">
          <h4>
            {editingTier
              ? 'Редактирование тарифа'
              : 'Новый тариф'}
          </h4>

          {editingTier && (
            <button
              type="button"
              className="creator-tier-cancel"
              onClick={resetForm}
            >
              Отмена
            </button>
          )}
        </div>

        <div className="creator-tier-field">
          <label>Название тарифа</label>

          <input
            type="text"
            className="pandora-input"
            value={form.tier_name}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                tier_name: e.target.value,
              }))
            }
            placeholder="Например, Premium"
            minLength={2}
            maxLength={60}
            required
          />
        </div>

        <div className="creator-tier-field">
          <label>Цена за месяц (TMT)</label>

          <input
            type="number"
            className="pandora-input creator-tier-price-input"
            value={form.monthly_price}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                monthly_price: e.target.value,
              }))
            }
            placeholder="0 — бесплатный тариф"
            min="0"
            step="0.01"
            required
          />

          <small>
            Укажите 0 для создания бесплатной подписки.
          </small>
        </div>

        <div className="creator-tier-field">
          <label>Преимущества тарифа</label>

          <textarea
            className="pandora-input creator-tier-textarea"
            value={form.benefits}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                benefits: e.target.value,
              }))
            }
            placeholder={'Каждое преимущество с новой строки:\nЗакрытые публикации\nЭксклюзивные материалы\nРанний доступ'}
            rows={5}
          />

          <small>
            Каждая новая строка станет отдельным преимуществом.
          </small>
        </div>

        <button
          type="submit"
          className="pandora-button creator-tier-save"
          disabled={saving}
        >
          {saving
            ? 'Сохранение...'
            : editingTier
            ? 'Сохранить изменения'
            : 'Создать тариф'}
        </button>
      </form>

      <div className="creator-tier-list-heading">
        <h4>Ваши тарифы</h4>
        <span>{tiers.length} всего</span>
      </div>

      {loading ? (
        <div className="creator-tiers-empty">
          Загрузка тарифов...
        </div>
      ) : tiers.length === 0 ? (
        <div className="creator-tiers-empty">
          <strong>Тарифов пока нет</strong>
          <p>
            Создайте первый бесплатный или платный уровень подписки.
          </p>
        </div>
      ) : (
        <div className="creator-tier-list">

          {activeTiers.map((tier, index) => (
            <div className="creator-tier-card" key={tier.id}>

              {/* Название уровня */}
              <div className="creator-tier-card-heading">
                <h4 className="creator-tier-title">
                  Уровень {index + 1} — {tier.tier_name}
                </h4>
              </div>

              {/* Цена */}
              <div className="creator-tier-price-line">
                {Number(tier.monthly_price) === 0 ? (
                  <strong>Бесплатно</strong>
                ) : (
                  <>
                    <strong>
                      {Number(tier.monthly_price).toLocaleString('ru-RU')} TMT
                    </strong>
                    <span>/ месяц</span>
                  </>
                )}
              </div>

              {/* Преимущества */}
              {tier.benefits?.length > 0 && (
                <ul className="creator-tier-benefits">
                  {tier.benefits.map((benefit, benefitIndex) => (
                    <li key={`${tier.id}-${benefitIndex}`}>
                      {benefit}
                    </li>
                  ))}
                </ul>
              )}

              {/* Кнопки */}
              <div className="creator-tier-actions">
                <button
                  type="button"
                  className="creator-tier-edit-button"
                  onClick={() => startEditing(tier)}
                  disabled={saving || updatingId === tier.id}
                >
                  Редактировать
                </button>

                <button
                  type="button"
                  className="creator-tier-archive-button"
                  onClick={() => changeTierStatus(tier)}
                  disabled={updatingId === tier.id}
                >
                  {updatingId === tier.id
                    ? 'Обработка...'
                    : 'В архив'}
                </button>
              </div>

            </div>
          ))}

          {archivedTiers.length > 0 && (
            <div className="creator-tier-archive">
              <h4>Архив тарифов</h4>

              {archivedTiers.map((tier) => (
                <div
                  className="creator-tier-archived-card"
                  key={tier.id}
                >
                  <div>
                    <strong>{tier.tier_name}</strong>
                    <small>
                      {tier.status === 'archived'
                        ? 'В архиве'
                        : 'Приостановлен'}
                    </small>
                  </div>

                  <button
                    type="button"
                    className="creator-tier-restore-button"
                    onClick={() => changeTierStatus(tier)}
                    disabled={updatingId === tier.id}
                  >
                    {updatingId === tier.id
                      ? 'Обработка...'
                      : 'Восстановить'}
                  </button>
                </div>
              ))}
            </div>
          )}

        </div>
      )}

    </section>
  )
}

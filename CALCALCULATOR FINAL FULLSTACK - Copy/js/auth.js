/**
 * Authentication Management Module
 * Validates inputs, handles registration, login, and active user session.
 */

import { api } from './api.js'
import { validateCredentials } from './validators.js'

export { validateCredentials, validateSubjectData } from './validators.js'

const messageOf = (err) => err?.message || 'Something went wrong. Please try again.'

export const auth = {
  /** Asks the server who the current session belongs to. Resolves to null when signed out. */
  async getCurrentUser() {
    try {
      return (await api.get('/api/auth/me')).user
    } catch {
      return null
    }
  },

  async login(email, password) {
    const validated = validateCredentials({ email, password })
    if (validated.error) return { error: validated.error }
    try {
      const { user } = await api.post('/api/auth/login', { email: validated.email, password: validated.password })
      return { user }
    } catch (err) {
      return { error: messageOf(err) }
    }
  },

  async signUp(email, password) {
    const validated = validateCredentials({ email, password })
    if (validated.error) return { error: validated.error }
    try {
      const { user } = await api.post('/api/auth/signup', { email: validated.email, password: validated.password })
      return { user }
    } catch (err) {
      return { error: messageOf(err) }
    }
  },

  async logout() {
    try {
      await api.post('/api/auth/logout')
    } catch {
      // the cookie is cleared server-side; a network failure here still ends the local session
    }
  },

  async forgotPassword(email) {
    try {
      const { message } = await api.post('/api/auth/forgot-password', { email })
      return { message }
    } catch (err) {
      return { error: messageOf(err) }
    }
  },

  async resetPassword(token, password) {
    try {
      const { message } = await api.post('/api/auth/reset-password', { token, password })
      return { message }
    } catch (err) {
      return { error: messageOf(err) }
    }
  },
}

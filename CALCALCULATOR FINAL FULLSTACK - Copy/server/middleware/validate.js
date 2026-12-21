/**
 * validate(fn, pick) runs a shared validator on req.body.
 * On success the cleaned data is placed on req.valid, otherwise 400 { error }.
 */
export const validate = (validator) => (req, res, next) => {
  const result = validator(req.body)
  if (result.error) return res.status(400).json({ error: result.error })
  req.valid = result.data ?? result
  next()
}

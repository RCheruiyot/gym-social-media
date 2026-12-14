const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:5000';

const validationMessages = {
  'Choose a different profile photo.': 'Choose a different JPEG, PNG or WebP photo and try again.',
  'Enter a valid price per session.': 'Enter the session price in dollars with up to two decimal places.',
  'Enter your experience in whole years.': 'Enter your experience in whole years.',
  'username, email, password, and role are required': 'Enter your name, email, and password, then choose Client or Trainer.',
  'email and password are required': 'Enter your email and password to log in.',
  'email must be valid': 'Enter a valid email address, such as name@example.com.',
  'role must be client or trainer': 'Choose Client or Trainer to create your account.',
  'password must be at least 8 characters': 'Choose a password with at least 8 characters.',
  'An account with that email or username already exists': 'An account already uses this email or name. Try logging in, or use a different email or name.',
  'Invalid email or password': 'The email or password is incorrect. Check both and try again.',
};

const postJson = async (path, body) => {
  const action = path.endsWith('/signup') ? 'create your account' : 'log you in';
  const fallback = `We couldn’t ${action}. Please try again.`;
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Unable to connect. Check your internet connection and try again.');
  }

  if (response.status === 429) {
    throw new Error('Too many attempts. Please wait a few minutes before trying again.');
  }
  if (response.status >= 500) {
    throw new Error(`We couldn’t ${action} because the service is temporarily unavailable. Please try again later.`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(fallback);
  }

  if (!response.ok) {
    throw new Error(validationMessages[payload?.message] || fallback);
  }
  if (!payload?.id || !['client', 'trainer'].includes(payload.role)) {
    throw new Error(fallback);
  }

  return payload;
};

export const signupUser = async ({ username, email, password, role, profile }) =>
  postJson('/api/auth/signup', { username, email, password, role, profile });

export const loginUser = async ({ email, password }) =>
  postJson('/api/auth/login', { email, password });

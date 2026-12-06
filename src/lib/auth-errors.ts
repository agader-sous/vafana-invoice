export function getAuthErrorMessage(message: string): string {
  const lower = message.toLowerCase();

  // Registration errors
  if (
    lower.includes("already registered") ||
    lower.includes("user already exists") ||
    lower.includes("already exists")
  ) {
    return "An account with this email already exists. Please sign in instead.";
  }

  if (lower.includes("password should be at least")) {
    return "Password must be at least 6 characters.";
  }

  if (lower.includes("weak password")) {
    return "Please choose a stronger password.";
  }

  // Network / connection errors
  if (
    lower.includes("failed to fetch") ||
    lower.includes("network error") ||
    lower.includes("connection") ||
    lower.includes("fetch")
  ) {
    return "Unable to connect to the server. Please check your internet connection and try again.";
  }

  // Rate-limit errors
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }

  if (lower.includes("signup is not enabled")) {
    return "Registration is currently disabled. Please contact support.";
  }

  // Login errors
  if (lower.includes("email not confirmed") || lower.includes("not confirmed")) {
    return "Please confirm your email address before signing in.";
  }

  if (
    lower.includes("invalid login") ||
    lower.includes("incorrect password") ||
    lower.includes("invalid credentials")
  ) {
    return "Invalid email or password. Please try again.";
  }

  if (lower.includes("invalid email")) {
    return "Please enter a valid email address.";
  }

  return "Something went wrong. Please try again.";
}

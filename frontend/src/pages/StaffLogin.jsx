import LoginScreen from '../components/LoginScreen'

/**
 * Where mentors, admins and super admins sign in. Same screen as the learner door;
 * the STAFF portal sent with the credentials is what the server checks, so a learner
 * account is refused here and a staff account is refused at the learner door.
 */
export default function StaffLogin() {
  return (
    <LoginScreen
      portal="STAFF"
      forgotTo="/forgot?staff=1"
      switchText="Are you a learner?"
      switchLinkText="Sign in here"
      switchTo="/"
    />
  )
}

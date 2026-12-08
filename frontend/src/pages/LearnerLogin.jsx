import FaqBlock from '../components/FaqBlock'
import LoginScreen from '../components/LoginScreen'

/**
 * Where learners sign in. The admin-entered sign-in questions stay under the form
 * (they render nothing until some are published). Staff have their own door, /staff.
 */
export default function LearnerLogin() {
  return (
    <LoginScreen
      portal="LEARNER"
      forgotTo="/forgot"
      switchText="Mentor or admin?"
      switchLinkText="Sign in here"
      switchTo="/staff"
      extra={<FaqBlock publicMode title="Trouble signing in" />}
    />
  )
}

import { Component, type ErrorInfo, type ReactNode } from 'react'

// it throws, only its own place says so, with a way to try again, and the rest of Settings goes on working.

interface Props {
  /** What to show in its place; `reset` draws the part again. */
  fallback: (error: Error, reset: () => void) => ReactNode
  children: ReactNode
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('A part of the page failed to draw:', error, info.componentStack)
  }

  reset = () => this.setState({ error: null })

  render() {
    return this.state.error
      ? this.props.fallback(this.state.error, this.reset)
      : this.props.children
  }
}

import { TriangleAlert } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Shows a way out instead of a blank page if rendering crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Hushscribe crashed:', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="crash" role="alert">
        <span className="crash-icon">
          <TriangleAlert />
        </span>
        <h1>Something went wrong</h1>
        <p>Your saved transcripts are still on this device. Reloading usually fixes this.</p>
        <pre>{error.message}</pre>
        <div className="crash-actions">
          <button className="primary" onClick={() => location.reload()}>
            Reload
          </button>
          <button onClick={() => this.setState({ error: null })}>Try to continue</button>
        </div>
      </div>
    )
  }
}

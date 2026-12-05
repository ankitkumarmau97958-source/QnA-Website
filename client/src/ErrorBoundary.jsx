import { Component } from "react";

// Shows a friendly message with a reload button instead of a blank page if something crashes.
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("App crashed:", error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="center">
        <div className="card">
          <h1 className="brand">QnA</h1>
          <p>Something went wrong while showing this page.</p>
          <p className="muted small">{String(this.state.error?.message || this.state.error)}</p>
          <button className="primary" onClick={() => location.reload()}>Reload</button>
          <a href="/" className="small">Go to home</a>
        </div>
      </div>
    );
  }
}

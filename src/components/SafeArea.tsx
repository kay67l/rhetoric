import { Component, type ReactNode } from "react";

/** If one page or section can't be shown, say so there instead of blanking the
 *  whole app. It tries again when `on` changes (another page, another section). */
export default class SafeArea extends Component<{ on: string; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: String((e as Error)?.message ?? e) };
  }
  componentDidUpdate(prev: { on: string }) {
    if (prev.on !== this.props.on && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page-wrap">
        <h2>This page couldn't be shown</h2>
        <p className="saved">Your files are safe. The rest of Rhetoric still works.</p>
        <p className="error">{this.state.error}</p>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}

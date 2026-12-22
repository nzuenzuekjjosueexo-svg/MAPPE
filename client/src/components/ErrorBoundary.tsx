import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getMessages } from '../i18n';
import { loadPrefs } from '../prefs/prefs';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[UI ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const copy = getMessages(loadPrefs().locale).gameplayExtras.errorBoundary;

    return (
      <div className="app-shell flex items-center justify-center p-6">
        <div className="studio-card max-w-md w-full p-6 text-center flex flex-col gap-4">
          <h1 className="text-xl font-display font-bold text-slate-50">
            {copy.title}
          </h1>
          <p className="text-sm text-[#8D98A8] leading-relaxed">
            {copy.body}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary min-h-[46px] px-5 rounded-xl text-sm font-semibold"
          >
            {copy.reloadBtn}
          </button>
        </div>
      </div>
    );
  }
}

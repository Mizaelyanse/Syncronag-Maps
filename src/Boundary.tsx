import { Component, type ReactNode } from 'react';
import { report } from './errors';

/** Se uma tela quebrar, mostra como voltar em vez de deixar tudo em branco. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown, info: { componentStack?: string | null }) { report(error, info.componentStack?.split('\n').slice(0, 6).join('\n')); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="login"><form onSubmit={(e) => { e.preventDefault(); location.reload(); }}>
        <h1>Algo deu errado</h1>
        <p>O suporte já foi avisado. O que você desenhou está salvo neste aparelho.</p>
        <button className="primary">Abrir de novo</button>
      </form></div>
    );
  }
}

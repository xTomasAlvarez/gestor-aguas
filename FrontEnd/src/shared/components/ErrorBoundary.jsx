import { Component } from "react";

class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error, info) {
        console.error("[ErrorBoundary]", error, info);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
                    <div className="max-w-sm w-full bg-white rounded-3xl shadow-xl border border-slate-200 p-8 text-center">
                        <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center">
                            <span className="text-2xl font-black text-red-600">!</span>
                        </div>
                        <h1 className="text-lg font-extrabold text-slate-800 mb-2">
                            Ocurrió un error inesperado
                        </h1>
                        <p className="text-sm text-slate-500 mb-6">
                            La vista tuvo un problema al renderizar. Podés recargar para continuar trabajando.
                        </p>
                        <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm transition-colors"
                        >
                            Recargar aplicación
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

export default ErrorBoundary;

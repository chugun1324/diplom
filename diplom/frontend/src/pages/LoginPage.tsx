import { FormEvent, useState } from "react";

type Props = {
  onLogin: (login: string, password: string) => Promise<void>;
};

export function LoginPage({ onLogin }: Props) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await onLogin(login.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка входа");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-root">
      <section className="auth-card">
        <h1>CollegeChat</h1>
        <p>Закрытый мессенджер колледжа</p>

        <form onSubmit={submit}>
          <label>
            Логин
            <input value={login} onChange={(event) => setLogin(event.target.value)} required minLength={2} />
          </label>

          <label>
            Пароль
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} />
          </label>

          {error ? <div className="error">{error}</div> : null}

          <button type="submit" disabled={loading}>
            {loading ? "Вход..." : "Войти"}
          </button>
        </form>
      </section>
    </main>
  );
}

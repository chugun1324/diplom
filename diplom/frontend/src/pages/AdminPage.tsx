import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import type { Group, Role, User } from "../types";

type Props = {
  onBack: () => void;
};

type NewUserForm = {
  fullName: string;
  role: Role;
  email: string;
  phone: string;
  groupId: string;
};

type NewGroupForm = {
  name: string;
  code: string;
  year: string;
};

export function AdminPage({ onBack }: Props) {
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [query, setQuery] = useState("");
  const [newUser, setNewUser] = useState<NewUserForm>({ fullName: "", role: "STUDENT", email: "", phone: "", groupId: "" });
  const [newGroup, setNewGroup] = useState<NewGroupForm>({ name: "", code: "", year: String(new Date().getFullYear()) });
  const [message, setMessage] = useState<string | null>(null);

  const loadUsers = async (search?: string) => {
    const response = await api.get<{ users: User[] }>("/admin/users", {
      params: search ? { q: search } : {}
    });
    setUsers(response.data.users);
  };

  const loadGroups = async () => {
    const response = await api.get<{ groups: Group[] }>("/admin/groups");
    setGroups(response.data.groups);
  };

  useEffect(() => {
    void Promise.all([loadUsers(), loadGroups()]);
  }, []);

  const createUser = async (event: FormEvent) => {
    event.preventDefault();
    const payload: Record<string, unknown> = {
      fullName: newUser.fullName,
      role: newUser.role
    };

    if (newUser.email.trim()) {
      payload.email = newUser.email.trim();
    }

    if (newUser.phone.trim()) {
      payload.phone = newUser.phone.trim();
    }

    if (newUser.role === "STUDENT") {
      payload.groupId = newUser.groupId;
    }

    const response = await api.post<{ user: User; temporaryPassword: string }>("/admin/users", payload);
    setMessage(`Создан пользователь ${response.data.user.login}. Временный пароль: ${response.data.temporaryPassword}`);
    setNewUser({ fullName: "", role: "STUDENT", email: "", phone: "", groupId: "" });
    await loadUsers();
  };

  const createGroup = async (event: FormEvent) => {
    event.preventDefault();
    await api.post("/admin/groups", {
      name: newGroup.name,
      code: newGroup.code,
      year: Number(newGroup.year)
    });
    setNewGroup({ name: "", code: "", year: String(new Date().getFullYear()) });
    await loadGroups();
    setMessage("Группа создана");
  };

  const blockToggle = async (user: User) => {
    await api.patch(`/admin/users/${user.id}/active`, { isActive: !user.isActive });
    await loadUsers(query || undefined);
  };

  const resetPassword = async (user: User) => {
    const response = await api.post<{ temporaryPassword: string }>(`/admin/users/${user.id}/reset-password`);
    setMessage(`Новый пароль для ${user.login}: ${response.data.temporaryPassword}`);
  };

  const importCsv = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const response = await api.post<{ created: Array<{ login: string; temporaryPassword: string }>; errors: Array<{ row: number; error: string }> }>(
      "/admin/users/import-csv",
      form
    );
    setMessage(`Импорт: создано ${response.data.created.length}, ошибок ${response.data.errors.length}`);
    await loadUsers();
  };

  return (
    <main className="admin-root">
      <header>
        <h1>Админ-панель</h1>
        <button onClick={onBack}>К чатам</button>
      </header>

      {message ? <p className="notice">{message}</p> : null}

      <section className="admin-grid">
        <article>
          <h2>Создать пользователя</h2>
          <form onSubmit={createUser} className="stack">
            <input placeholder="ФИО" value={newUser.fullName} onChange={(e) => setNewUser((prev) => ({ ...prev, fullName: e.target.value }))} required />
            <select value={newUser.role} onChange={(e) => setNewUser((prev) => ({ ...prev, role: e.target.value as Role }))}>
              <option value="STUDENT">STUDENT</option>
              <option value="TEACHER">TEACHER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
            {newUser.role === "STUDENT" ? (
              <select value={newUser.groupId} onChange={(e) => setNewUser((prev) => ({ ...prev, groupId: e.target.value }))} required>
                <option value="">Выберите группу</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.code} - {group.name}
                  </option>
                ))}
              </select>
            ) : null}
            <input placeholder="Email (опционально)" value={newUser.email} onChange={(e) => setNewUser((prev) => ({ ...prev, email: e.target.value }))} />
            <input placeholder="Телефон (опционально)" value={newUser.phone} onChange={(e) => setNewUser((prev) => ({ ...prev, phone: e.target.value }))} />
            <button type="submit">Создать</button>
          </form>
        </article>

        <article>
          <h2>Создать группу</h2>
          <form onSubmit={createGroup} className="stack">
            <input placeholder="Название" value={newGroup.name} onChange={(e) => setNewGroup((prev) => ({ ...prev, name: e.target.value }))} required />
            <input placeholder="Код" value={newGroup.code} onChange={(e) => setNewGroup((prev) => ({ ...prev, code: e.target.value }))} required />
            <input placeholder="Год" value={newGroup.year} onChange={(e) => setNewGroup((prev) => ({ ...prev, year: e.target.value }))} required />
            <button type="submit">Создать группу</button>
          </form>

          <h3>Импорт CSV</h3>
          <input
            type="file"
            accept=".csv"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void importCsv(file);
              }
            }}
          />
        </article>
      </section>

      <section>
        <h2>Пользователи</h2>
        <input placeholder="Поиск по ФИО/логину" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button onClick={() => void loadUsers(query || undefined)}>Искать</button>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ФИО</th>
                <th>Логин</th>
                <th>Роль</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.fullName}</td>
                  <td>{user.login}</td>
                  <td>{user.role}</td>
                  <td>{user.isActive ? "Активен" : "Заблокирован"}</td>
                  <td>
                    <button onClick={() => void blockToggle(user)}>{user.isActive ? "Блок" : "Разблок"}</button>
                    <button onClick={() => void resetPassword(user)}>Сброс пароля</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AxiosError } from "axios";
import { api } from "../api/client";
import type { Chat, Group, Message, User } from "../types";
import { useSocket } from "../hooks/useSocket";

type Props = {
  token: string;
  me: User;
  onLogout: () => void;
};

export function ChatPage({ token, me, onLogout }: Props) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [directory, setDirectory] = useState<User[]>([]);
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadByChat, setUnreadByChat] = useState<Record<string, number>>({});
  const [freshByChat, setFreshByChat] = useState<Record<string, boolean>>({});
  const [sectionsOpen, setSectionsOpen] = useState({
    chats: true,
    users: false,
    groups: false
  });
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const latestMessageAtRef = useRef<string | null>(null);
  const selectedChatIdRef = useRef<string | null>(null);
  const freshTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const seenMessagesRef = useRef<{ set: Set<string>; queue: string[] }>({
    set: new Set<string>(),
    queue: []
  });
  const { socket, connected } = useSocket(token);

  const rememberMessage = (messageId: string) => {
    if (seenMessagesRef.current.set.has(messageId)) {
      return false;
    }
    seenMessagesRef.current.set.add(messageId);
    seenMessagesRef.current.queue.push(messageId);

    if (seenMessagesRef.current.queue.length > 5000) {
      const removed = seenMessagesRef.current.queue.shift();
      if (removed) {
        seenMessagesRef.current.set.delete(removed);
      }
    }

    return true;
  };

  const selectedTitle = useMemo(() => {
    if (!selectedChat) {
      return "Выберите чат";
    }

    if (selectedChat.type === "GROUP") {
      return selectedChat.title || selectedChat.group?.name || "Групповой чат";
    }

    const partner = selectedChat.participants.find((item) => item.id !== me.id);
    return partner?.fullName || selectedChat.title || "Личный чат";
  }, [selectedChat, me.id]);

  const mediaBaseUrl = useMemo(() => {
    const value = (import.meta.env.VITE_SOCKET_URL as string | undefined) || "http://localhost:8080";
    return value.replace(/\/$/, "");
  }, []);

  const resolveMediaUrl = (raw?: string | null) => {
    if (!raw) {
      return null;
    }
    if (raw.startsWith("http://") || raw.startsWith("https://")) {
      return raw;
    }
    if (raw.startsWith("/")) {
      return `${mediaBaseUrl}${raw}`;
    }
    return `${mediaBaseUrl}/${raw}`;
  };

  const markChatFresh = (chatId: string) => {
    setFreshByChat((prev) => ({ ...prev, [chatId]: true }));
    if (freshTimersRef.current[chatId]) {
      clearTimeout(freshTimersRef.current[chatId]);
    }
    freshTimersRef.current[chatId] = setTimeout(() => {
      setFreshByChat((prev) => ({ ...prev, [chatId]: false }));
      delete freshTimersRef.current[chatId];
    }, 2600);
  };

  const loadChats = async (activeChatId?: string) => {
    const response = await api.get<{ chats: Chat[] }>("/chats");
    const serverChats = response.data.chats;
    setChats(serverChats);
    setUnreadByChat((prev) => {
      const next: Record<string, number> = {};
      const selectedId = activeChatId ?? selectedChatIdRef.current;
      for (const chat of serverChats) {
        const localUnread = prev[chat.id] ?? 0;
        const serverUnread = chat.unreadCount ?? 0;
        next[chat.id] = chat.id === selectedId ? 0 : Math.max(localUnread, serverUnread);
      }
      return next;
    });
  };

  const loadDirectory = async (q?: string) => {
    const response = await api.get<{ users: User[] }>("/directory/users", {
      params: q ? { q } : {}
    });
    setDirectory(response.data.users);
  };

  const loadGroups = async () => {
    const response = await api.get<{ groups: Group[] }>("/directory/groups");
    setGroups(response.data.groups);
  };

  const openChat = async (chat: Chat) => {
    setSelectedChat(chat);
    setLoadingMessages(true);
    setSidebarOpen(false);
    setUnreadByChat((prev) => ({ ...prev, [chat.id]: 0 }));

    try {
      const response = await api.get<{ messages: Message[] }>(`/chats/${chat.id}/messages`);
      setMessages(response.data.messages);
      await api.post(`/chats/${chat.id}/read`);
      socket?.emit("chat:join", chat.id);
    } finally {
      setLoadingMessages(false);
    }
  };

  const toggleSection = (section: "chats" | "users" | "groups") => {
    setSectionsOpen((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const createDirectChat = async (targetUserId: string) => {
    const response = await api.post<{ chat: Chat }>(`/chats/direct/${targetUserId}`);
    await loadChats();
    await openChat(response.data.chat);
  };

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedChat || !text.trim()) {
      return;
    }
    setUploadError(null);

    const response = await api.post<{ message: Message }>(`/chats/${selectedChat.id}/messages`, {
      content: text.trim(),
      messageType: "TEXT"
    });
    rememberMessage(response.data.message.id);

    setMessages((prev) => {
      if (prev.some((item) => item.id === response.data.message.id)) {
        return prev;
      }
      return [...prev, response.data.message];
    });
    setChats((prev) => {
      const exists = prev.some((chat) => chat.id === selectedChat.id);
      if (!exists) {
        return prev;
      }
      const next = [...prev];
      const index = next.findIndex((item) => item.id === selectedChat.id);
      const [moved] = next.splice(index, 1);
      next.unshift({
        ...moved,
        lastMessageAt: response.data.message.createdAt
      });
      return next;
    });
    setUnreadByChat((prev) => ({ ...prev, [selectedChat.id]: 0 }));

    setText("");
  };

  const attachFile = async (file: File) => {
    if (!selectedChat || uploadingFile) {
      return;
    }

    const form = new FormData();
    form.append("file", file);
    setUploadingFile(true);
    setUploadError(null);

    try {
      const uploadResponse = await api.post<{ mediaUrl: string }>("/uploads/media", form);

      const messageResponse = await api.post<{ message: Message }>(`/chats/${selectedChat.id}/messages`, {
        content: file.name,
        messageType: "MEDIA",
        mediaUrl: uploadResponse.data.mediaUrl
      });

      rememberMessage(messageResponse.data.message.id);

      setMessages((prev) => {
        if (prev.some((item) => item.id === messageResponse.data.message.id)) {
          return prev;
        }
        return [...prev, messageResponse.data.message];
      });

      setChats((prev) => {
        const exists = prev.some((chat) => chat.id === selectedChat.id);
        if (!exists) {
          return prev;
        }
        const next = [...prev];
        const index = next.findIndex((item) => item.id === selectedChat.id);
        const [moved] = next.splice(index, 1);
        next.unshift({
          ...moved,
          lastMessageAt: messageResponse.data.message.createdAt
        });
        return next;
      });

      setUnreadByChat((prev) => ({ ...prev, [selectedChat.id]: 0 }));
    } catch (error) {
      if (error instanceof AxiosError) {
        const serverMessage = error.response?.data?.message;
        setUploadError(typeof serverMessage === "string" ? serverMessage : "Не удалось отправить вложение");
      } else {
        setUploadError("Не удалось отправить вложение");
      }
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  useEffect(() => {
    void Promise.all([loadChats(selectedChatIdRef.current ?? undefined), loadDirectory(), loadGroups()]);
  }, []);

  useEffect(() => {
    if (!socket) {
      return;
    }

    const onMessage = (message: Message) => {
      if (!rememberMessage(message.id)) {
        return;
      }

      setChats((prev) => {
        const exists = prev.some((chat) => chat.id === message.chatId);
        if (!exists) {
          void loadChats();
          return prev;
        }

        const next = [...prev];
        const index = next.findIndex((item) => item.id === message.chatId);
        const [moved] = next.splice(index, 1);
        next.unshift({
          ...moved,
          lastMessageAt: message.createdAt
        });
        return next;
      });

      if (selectedChat?.id === message.chatId) {
        setMessages((prev) => {
          if (prev.some((item) => item.id === message.id)) {
            return prev;
          }
          return [...prev, message];
        });
        if (message.sender.id !== me.id) {
          void api.post(`/chats/${message.chatId}/read`).catch(() => undefined);
        }
        setUnreadByChat((prev) => ({ ...prev, [message.chatId]: 0 }));
      } else if (message.sender.id !== me.id) {
        setUnreadByChat((prev) => ({
          ...prev,
          [message.chatId]: (prev[message.chatId] ?? 0) + 1
        }));
        markChatFresh(message.chatId);
      }
    };

    socket.on("message:new", onMessage);

    return () => {
      socket.off("message:new", onMessage);
    };
  }, [socket, selectedChat?.id, me.id]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadDirectory(search.trim() || undefined);
    }, 250);

    return () => clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    if (!socket || !selectedChat) {
      return;
    }
    socket.emit("chat:join", selectedChat.id);
  }, [socket, connected, selectedChat?.id]);

  useEffect(() => {
    selectedChatIdRef.current = selectedChat?.id ?? null;
  }, [selectedChat?.id]);

  useEffect(() => {
    if (!messagesRef.current) {
      return;
    }

    messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, selectedChat?.id]);

  useEffect(() => {
    latestMessageAtRef.current = messages.length ? messages[messages.length - 1].createdAt : null;
  }, [messages, selectedChat?.id]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      void loadChats(selectedChatIdRef.current ?? undefined);
      if (selectedChat) {
        const after = latestMessageAtRef.current;
        void api
          .get<{ messages: Message[] }>(`/chats/${selectedChat.id}/messages`, {
            params: after ? { after, limit: 120 } : { limit: 120 }
          })
          .then((response) => {
            let hasNewFromOthers = false;
            setMessages((prev) => {
              const map = new Map(prev.map((item) => [item.id, item]));
              for (const message of response.data.messages) {
                if (!map.has(message.id)) {
                  map.set(message.id, message);
                  if (message.sender.id !== me.id) {
                    hasNewFromOthers = true;
                  }
                }
              }
              return Array.from(map.values()).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
            });
            if (hasNewFromOthers) {
              void api.post(`/chats/${selectedChat.id}/read`).catch(() => undefined);
              setUnreadByChat((prev) => ({ ...prev, [selectedChat.id]: 0 }));
            }
          })
          .catch(() => undefined);
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [selectedChat?.id, me.id]);

  useEffect(() => {
    return () => {
      for (const key of Object.keys(freshTimersRef.current)) {
        clearTimeout(freshTimersRef.current[key]);
      }
    };
  }, []);

  return (
    <main className="chat-shell">
      <div className={`sidebar-overlay ${sidebarOpen ? "open" : ""}`} onClick={() => setSidebarOpen(false)} />
      <section className="chat-layout">
        <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
          <header>
            <button className="mobile-close" onClick={() => setSidebarOpen(false)}>
              Закрыть
            </button>
            <div>
              <strong>{me.fullName}</strong>
              <span>
                {me.role} {connected ? "• online" : "• offline"}
              </span>
            </div>
            <button onClick={onLogout}>Выйти</button>
          </header>

          <section className="sidebar-section">
            <button className="section-toggle" onClick={() => toggleSection("chats")}>
              <h3>Мои чаты</h3>
              <span>{sectionsOpen.chats ? "−" : "+"}</span>
            </button>
            {sectionsOpen.chats ? (
              <div className="list">
                {chats.map((chat) => {
                  const unread = unreadByChat[chat.id] ?? chat.unreadCount ?? 0;
                  const isFresh = freshByChat[chat.id];
                  return (
                    <button
                      key={chat.id}
                      className={`${chat.id === selectedChat?.id ? "active" : ""} ${unread > 0 ? "unread" : ""} ${isFresh ? "fresh" : ""}`.trim()}
                      onClick={() => void openChat(chat)}
                    >
                      <div className="chat-item-head">
                        <strong>{chat.type === "GROUP" ? chat.title : chat.participants.find((x) => x.id !== me.id)?.fullName || "Личный чат"}</strong>
                        {unread > 0 ? <span className="chat-unread-badge">{unread > 99 ? "99+" : unread}</span> : null}
                      </div>
                      <small>{chat.lastMessageAt ? new Date(chat.lastMessageAt).toLocaleString("ru-RU") : "без сообщений"}</small>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>

          <section className="sidebar-section">
            <button className="section-toggle" onClick={() => toggleSection("users")}>
              <h3>Поиск пользователей</h3>
              <span>{sectionsOpen.users ? "−" : "+"}</span>
            </button>
            {sectionsOpen.users ? (
              <>
                <input placeholder="ФИО или логин" value={search} onChange={(event) => setSearch(event.target.value)} />
                <div className="list compact">
                  {directory.map((user) => (
                    <button key={user.id} onClick={() => void createDirectChat(user.id)}>
                      <strong>{user.fullName}</strong>
                      <small>
                        {user.role}
                        {user.groupId ? ` • ${user.groupId}` : ""}
                      </small>
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </section>

          <section className="sidebar-section">
            <button className="section-toggle" onClick={() => toggleSection("groups")}>
              <h3>Группы</h3>
              <span>{sectionsOpen.groups ? "−" : "+"}</span>
            </button>
            {sectionsOpen.groups ? (
              <div className="list compact">
                {groups.map((group) => {
                  const chat = chats.find((item) => item.group?.id === group.id);
                  return (
                    <button key={group.id} onClick={() => chat && void openChat(chat)} disabled={!chat}>
                      <strong>
                        {group.code} - {group.name}
                      </strong>
                      <small>{chat ? "Открыть чат" : "Чат не найден"}</small>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        </aside>

        <section className="chat-window">
          <header className="chat-window-header">
            <div>
              <button className="mobile-menu" onClick={() => setSidebarOpen(true)}>
                Чаты
              </button>
              <h2>{selectedTitle}</h2>
            </div>
            <small>{selectedChat ? (selectedChat.type === "GROUP" ? "Групповой чат" : "Личный чат") : "Чат не выбран"}</small>
          </header>

          <div ref={messagesRef} className="messages">
            {!selectedChat ? <p>Выберите чат слева.</p> : null}
            {loadingMessages ? <p>Загрузка...</p> : null}
            {!loadingMessages &&
              messages.map((message) => (
                <article key={message.id} className={message.sender.id === me.id ? "mine" : ""}>
                  <strong>{message.sender.fullName}</strong>
                  <p>{message.content}</p>
                  {message.mediaUrl ? (
                    <a className="media-link" href={resolveMediaUrl(message.mediaUrl) || undefined} target="_blank" rel="noreferrer">
                      Открыть вложение
                    </a>
                  ) : null}
                  <small>{new Date(message.createdAt).toLocaleString("ru-RU")}</small>
                </article>
              ))}
          </div>

          <form className="send-form" onSubmit={sendMessage}>
            <button
              type="button"
              className={`attach-btn ${uploadingFile ? "busy" : ""}`}
              onClick={() => fileInputRef.current?.click()}
              disabled={!selectedChat || uploadingFile}
              title="Прикрепить файл"
            >
              {uploadingFile ? "..." : "📎"}
            </button>
            <input
              ref={fileInputRef}
              className="hidden-file-input"
              type="file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void attachFile(file);
                }
              }}
            />
            <input
              placeholder={selectedChat ? "Введите сообщение..." : "Сначала выберите чат"}
              value={text}
              onChange={(event) => setText(event.target.value)}
              disabled={!selectedChat}
            />
            <button type="submit" disabled={!selectedChat || !text.trim()}>
              Отправить
            </button>
            {uploadError ? <div className="upload-error">{uploadError}</div> : null}
          </form>
        </section>
      </section>
    </main>
  );
}

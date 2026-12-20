"use client";
import Caramelo from "@/components/Caramelo";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import VoiceSearchButton from "@/components/VoiceSearchButton";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
}

export default function GlobalChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "bot",
      text: "Au au! 🐶 Eu sou o Caramelo, seu assistente de busca do 0800. Me diga o que você está procurando (roupas, calçados, comida, serviços ou sua cidade) e eu farejo as melhores lojas para você!",
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  // Abre o Caramelo quando solicitado pelo menu tipo app
  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener("vz-open-agent", handleOpen);
    return () => window.removeEventListener("vz-open-agent", handleOpen);
  }, []);

  const handleSend = async (customText?: string) => {
    const textToSend = customText ?? input;
    if (!textToSend.trim()) return;

    const userMsg: ChatMessage = {
      id: "u_" + Date.now(),
      sender: "user",
      text: textToSend.trim(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const historyPayload = messages.slice(-5).map((m) => ({
        role: m.sender === "user" ? "user" : "assistant",
        content: m.text,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: textToSend,
          history: historyPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao consultar assistente");

      setMessages((prev) => [
        ...prev,
        {
          id: "b_" + Date.now(),
          sender: "bot",
          text: data.reply || "Aqui estão as lojas que encontrei:",
        },
      ]);
    } catch (err: any) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        {
          id: "err_" + Date.now(),
          sender: "bot",
          text: "Não foi possível carregar a resposta no momento. Pode tentar de novo?",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Botão Flutuante */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="chatbot-launcher global-launcher"
          aria-label="Falar com o Caramelo, assistente de busca do 0800"
        >
          <div className="chatbot-launcher-avatar global-vz-avatar">
            <Caramelo />
          </div>
          <span className="chatbot-launcher-badge">IA</span>
          <span className="chatbot-launcher-text">Caramelo · Busca IA</span>
          <span className="beta-badge">BETA</span>
        </button>
      )}

      {/* Janela de Chat */}
      {isOpen && (
        <div className="chatbot-window">
          <div className="chatbot-header">
            <div className="chatbot-header-info">
              <div className="chatbot-header-avatar global global-vz-avatar">
                <Caramelo hop />
              </div>
              <div>
                <strong>Caramelo <span className="beta-badge">BETA</span></strong>
                <span className="chatbot-header-status">
                  <span className="status-dot" /> 0800 · Assistente Oficial
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="chatbot-close-btn"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          <div className="chatbot-messages">
            {messages.map((m) => (
              <div key={m.id} className={`chatbot-msg ${m.sender}`}>
                <div className="chatbot-bubble">
                  <p style={{ whiteSpace: "pre-wrap" }}>{m.text}</p>
                </div>
              </div>
            ))}
            {loading && (
              <div className="chatbot-msg bot">
                <div className="chatbot-bubble typing">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="chatbot-input-bar">
            <VoiceSearchButton
              className="chatbot-tool-btn chatbot-voice-btn"
              title="Falar por voz (envia direto para o Caramelo)"
              onTranscript={(text) => {
                setInput(text);
              }}
              onFinalTranscript={(finalText) => {
                setInput("");
                handleSend(finalText);
              }}
            />

            <input
              type="text"
              placeholder="Ex: Procuro tênis na minha cidade..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={loading}
            />

            <button
              type="button"
              className="chatbot-send-btn"
              onClick={() => handleSend()}
              disabled={loading || !input.trim()}
              aria-label="Enviar"
            >
              ➤
            </button>
          </div>
        </div>
      )}
    </>
  );
}

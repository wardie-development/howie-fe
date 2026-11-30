'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';

type Config = { captcha: { enabled: boolean; api_key: string; script_url: string } };
type Captcha = {
  renderCaptcha: (
    container: HTMLElement,
    options: {
      apiKey: string;
      defaultLocale: string;
      onSuccess: (token: string) => void;
      onError: () => void;
      onPuzzleTimeout: () => void;
    },
  ) => void;
};
declare global {
  interface Window {
    AwsWafCaptcha?: Captcha;
  }
}

export default function SignupVerification({
  onChange,
}: {
  onChange: (token: string, ready: boolean) => void;
}) {
  const [config, setConfig] = useState<Config | null>(null),
    [scriptReady, setScriptReady] = useState(false),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const container = useRef<HTMLDivElement>(null),
    callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    const controller = new AbortController();
    callback.current('', false);
    setError('');
    setConfig(null);
    api<Config>('security/config/', { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        if (value.captcha.enabled) {
          const url = new URL(value.captcha.script_url);
          if (url.protocol !== 'https:' || !url.hostname.endsWith('.awswaf.com'))
            throw new Error('Verificação indisponível.');
        }
        setConfig(value);
        if (!value.captcha.enabled) callback.current('', true);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Não foi possível carregar a verificação de segurança.');
      });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    if (!config?.captcha.enabled || !scriptReady || !container.current || !window.AwsWafCaptcha)
      return;
    let active = true;
    const element = container.current;
    element.replaceChildren();
    try {
      window.AwsWafCaptcha.renderCaptcha(element, {
        apiKey: config.captcha.api_key,
        defaultLocale: 'pt-BR',
        onSuccess: (token) => {
          if (active) {
            setError('');
            callback.current(token, true);
          }
        },
        onError: () => {
          if (active) {
            callback.current('', false);
            setError('Confira a verificação e tente novamente.');
          }
        },
        onPuzzleTimeout: () => {
          if (active) {
            callback.current('', false);
            setError('A verificação expirou. Tente novamente.');
          }
        },
      });
    } catch {
      setError('Não foi possível iniciar a verificação de segurança.');
    }
    return () => {
      active = false;
      element.replaceChildren();
    };
  }, [config, scriptReady]);
  if (config && !config.captcha.enabled) return null;
  return (
    <div className="signup-verification">
      <div className="signup-verification-label">
        <ShieldCheck size={16} />
        Verificação de segurança
      </div>
      {!config && !error && (
        <p role="status">
          <LoaderCircle className="spin" size={15} />
          Preparando verificação…
        </p>
      )}
      {config?.captcha.enabled && (
        <>
          <Script
            src={config.captcha.script_url}
            strategy="afterInteractive"
            onReady={() => setScriptReady(true)}
            onError={() => setError('Não foi possível carregar a verificação de segurança.')}
          />
          <div ref={container} />
        </>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="text-link"
            onClick={() => setRetry((value) => value + 1)}
          >
            Tentar novamente
          </button>
        </div>
      )}
    </div>
  );
}

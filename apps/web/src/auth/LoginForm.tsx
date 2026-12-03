import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { useLogin } from '../api/queries';
import { Button } from '../ui';
import { Field, FormError } from './fields';

export function LoginForm() {
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const err = login.error instanceof ApiError ? login.error : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  return (
    <form onSubmit={submit}>
      <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Field label="Mật khẩu" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {login.error && (
        <FormError message={err?.code === 'INVALID_CREDENTIALS' ? 'Email hoặc mật khẩu không đúng' : 'Đăng nhập thất bại, thử lại'} />
      )}
      <Button variant="primary" type="submit" block className="auth-submit" disabled={login.isPending}>
        Đăng nhập
      </Button>
    </form>
  );
}

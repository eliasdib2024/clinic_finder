import { tx } from '../../lib/i18n';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

/**
 * Every "Sign out" button asks first.
 *   const signOut = useSignOut();
 *   <button onClick={signOut.ask}>Sign out</button>
 *   {signOut.dialog}
 */
export function useSignOut() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const confirm = async () => {
    await logout();
    navigate('/login', { replace: true });
    toast.info(tx('Signed out'), { body: tx('See you soon.') });
  };
  const dialog = (
    <ConfirmDialog open={open} onClose={() => setOpen(false)} onConfirm={confirm} tone="primary"
      title={tx('Sign out?')}
      description={tx('Are you sure you want to sign out? You will need your password to sign in again.')}
      confirmLabel={tx('Sign out')} cancelLabel={tx('Stay signed in')} />
  );
  return { ask: () => setOpen(true), dialog };
}

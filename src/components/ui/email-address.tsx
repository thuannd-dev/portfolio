import { profile } from '@/data/profile';

// Prefer two readable parts without introducing spaces into the copied address.
export function EmailAddress() {
  const at = profile.email.lastIndexOf('@');
  return (
    <>
      {profile.email.slice(0, at)}
      <wbr />
      {profile.email.slice(at)}
    </>
  );
}

import Spinner from './Spinner';

export default function FullPageLoader({ label = 'Loading MailFlow' }) {
  return (
    <div className="grid min-h-screen place-items-center">
      <Spinner label={label} />
    </div>
  );
}

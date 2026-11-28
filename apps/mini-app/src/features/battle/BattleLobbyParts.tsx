import { Share2, Copy, Check } from '../../components/ui/icons.js';
import { getInitials } from './battleHelpers.js';

interface PlayerAvatarProps {
  photoUrl?: string | null;
  displayName?: string | null;
  sizeClass?: string;
  textSizeClass?: string;
}

export function PlayerAvatar({
  photoUrl,
  displayName,
  sizeClass = 'h-12 w-12',
  textSizeClass = 'text-xl',
}: PlayerAvatarProps) {
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={displayName || 'Player'}
        className={`${sizeClass} rounded-full object-cover bg-tg-section`}
      />
    );
  }

  return (
    <div
      className={`flex ${sizeClass} items-center justify-center rounded-full bg-tg-button ${textSizeClass} font-bold text-tg-button-text`}
    >
      {getInitials(displayName)}
    </div>
  );
}

interface LobbyShareButtonsProps {
  copied: boolean;
  onShare: () => void;
  onCopy: () => void;
  sharePrimary?: boolean;
  buttonHeightClass?: string;
}

export function LobbyShareButtons({
  copied,
  onShare,
  onCopy,
  sharePrimary = false,
  buttonHeightClass = 'h-10',
}: LobbyShareButtonsProps) {
  return (
    <div className="grid w-full grid-cols-2 gap-2">
      <button
        type="button"
        onClick={onShare}
        className={`flex ${buttonHeightClass} items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-opacity hover:opacity-90 active:opacity-75 ${
          sharePrimary
            ? 'bg-tg-button text-tg-button-text shadow-sm'
            : 'bg-tg-secondary-bg text-tg-text'
        }`}
      >
        <Share2 className="h-3.5 w-3.5" />
        <span>Share Invite</span>
      </button>
      <button
        type="button"
        onClick={onCopy}
        className={`flex ${buttonHeightClass} items-center justify-center gap-1.5 rounded-xl bg-tg-secondary-bg px-3 text-xs font-bold text-tg-text transition-opacity hover:opacity-90 active:opacity-75`}
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-tg-button" />
            <span className="text-tg-button">Copied!</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5 text-tg-hint" />
            <span>Copy Link</span>
          </>
        )}
      </button>
    </div>
  );
}

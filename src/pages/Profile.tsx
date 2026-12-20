import { useEffect, useState } from "react";
import { CircleUserRound, Moon, Save, Sun, SunMoon } from "lucide-react";
import type { Theme } from "../hooks/useTheme";
import type { UserAccount } from "../types/finance";

interface Props {
  user: UserAccount;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  onSave: (updatedUser: UserAccount) => void;
}

const Profile = ({ user, theme, onThemeChange, onSave }: Props) => {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
  }, [user.name, user.email]);

  const saveProfile = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = name.trim();
    const nextEmail = email.trim();
    if (!nextName || !nextEmail) {
      setMessage("Name and email address are required.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(nextEmail)) {
      setMessage("Enter a valid email address.");
      return;
    }
    onSave({ ...user, name: nextName, email: nextEmail });
    setMessage("Profile updated successfully.");
  };

  return (
    <div className="page-content profile-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ACCOUNT</span>
          <h1>Profile</h1>
          <p>Manage the name and email shown across your FinTrack account.</p>
        </div>
      </div>

      <section className="chart-panel profile-details-panel" aria-labelledby="profile-details-title">
        <div className="chart-panel-header">
          <div>
            <h3 id="profile-details-title"><CircleUserRound size={18} /> Profile details</h3>
            <p>These details are stored locally with your account.</p>
          </div>
          <div className="profile-page-avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "U"}</div>
        </div>

        <form onSubmit={saveProfile}>
          <div className="form-grid profile-form-grid">
            <label>
              Full name
              <input autoComplete="name" value={name} onChange={(event) => { setName(event.target.value); setMessage(null); }} placeholder="Your full name" required />
            </label>
            <label>
              Email address
              <input type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setMessage(null); }} placeholder="you@example.com" required />
            </label>
          </div>
          <div className="profile-form-footer">
            {message && <span className={message.includes("successfully") ? "field-hint" : "error-message"} role="status">{message}</span>}
            <button className="primary-button" type="submit"><Save size={16} /> Save profile</button>
          </div>
        </form>
      </section>

      <section className="chart-panel profile-theme-panel" aria-labelledby="profile-theme-title">
        <div className="chart-panel-header">
          <div>
            <h3 id="profile-theme-title"><SunMoon size={18} /> Appearance</h3>
            <p>Choose the colour mode for your FinTrack workspace.</p>
          </div>
        </div>
        <div className="profile-theme-row">
          <div className="profile-theme-copy">
            <strong>{theme === "light" ? "White mode" : "Dark mode"}</strong>
            <span>
              {theme === "light"
                ? "Light surfaces, dark text and soft borders across every page."
                : "Black canvas with charcoal panels and light text across every page."}
            </span>
          </div>
          <div className="profile-theme-switch" role="group" aria-label="Colour mode">
            <span className="profile-theme-thumb" data-theme={theme} aria-hidden="true" />
            <button
              type="button"
              className={theme === "dark" ? "active" : ""}
              aria-pressed={theme === "dark"}
              onClick={() => onThemeChange("dark")}
            >
              <Moon size={14} /> Dark
            </button>
            <button
              type="button"
              className={theme === "light" ? "active" : ""}
              aria-pressed={theme === "light"}
              onClick={() => onThemeChange("light")}
            >
              <Sun size={14} /> White
            </button>
          </div>
        </div>
      </section>

      <section className="profile-account-note" aria-label="Profile account information">
        <div><span>Account created</span><strong>{new Date(user.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</strong></div>
        <div><span>Preferred currency</span><strong>{user.currency}</strong></div>
        <div><span>Saved transactions</span><strong>{user.transactions.length}</strong></div>
      </section>
    </div>
  );
};

export default Profile;

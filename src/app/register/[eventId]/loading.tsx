import "./loading.css";

function SkeletonBlock({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`public-registration-loading-block ${className}`} />;
}

function SkeletonField({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`public-registration-field ${className}`}>
      <SkeletonBlock className="public-registration-loading-label" />
      <SkeletonBlock className="public-registration-loading-input" />
    </div>
  );
}

export default function RegistrationLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading event registration"
      className="public-registration-page public-registration-loading"
      role="status"
    >
      <div className="public-registration-wrap" aria-hidden="true">
        <div className="public-registration-brand">
          <SkeletonBlock className="public-registration-loading-brand-mark" />
          <SkeletonBlock className="public-registration-loading-brand-name" />
        </div>
        <section className="public-registration-card">
          <div className="public-registration-heading">
            <SkeletonBlock className="public-registration-loading-kicker" />
            <div className="public-registration-loading-title">
              <SkeletonBlock />
              <SkeletonBlock />
            </div>
            <SkeletonBlock className="public-registration-loading-description" />
          </div>
          <div className="public-registration-meta">
            {[0, 1, 2].map((item) => (
              <div className="public-registration-meta-item" key={item}>
                <SkeletonBlock className="public-registration-loading-meta-icon" />
                <SkeletonBlock className="public-registration-loading-meta-line" />
              </div>
            ))}
          </div>
          <div className="public-registration-form-heading">
            <SkeletonBlock className="public-registration-loading-form-title" />
            <SkeletonBlock className="public-registration-loading-form-description" />
          </div>
          <div className="public-registration-form">
            <div className="public-registration-fields">
              <SkeletonField />
              <SkeletonField />
            </div>
            <SkeletonField />
            <SkeletonField />
            <div className="public-registration-fields">
              <SkeletonField />
              <SkeletonField />
            </div>
            <SkeletonField />
            <SkeletonBlock className="public-registration-loading-submit" />
          </div>
        </section>
        <SkeletonBlock className="public-registration-loading-footer" />
      </div>
    </main>
  );
}

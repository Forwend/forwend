import styles from "./docs.module.css";

/** Shown on the docs home and the legal pages until launch (R-263). */
export function PrelaunchNotice() {
  return (
    <div className={styles.testNotice}>
      <p>
        <strong>Forwend is in development and has not launched yet.</strong> Some features and text
        may be unfinished or wrong, and they can change before launch.
      </p>
    </div>
  );
}

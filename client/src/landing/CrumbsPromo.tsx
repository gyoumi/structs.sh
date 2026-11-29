import { Link } from 'react-router-dom';
import { ArrowRightIcon } from '@/ui/icons';
import landing from './Landing.module.css';
import styles from './CrumbsPromo.module.css';

const TILES = ['C', 'R', 'U', 'M', 'B', 'S'];

const CrumbsPromo = () => (
  <section aria-labelledby="crumbs-promo-title" className={styles.promo}>
    <div className={`${landing.wrap} ${styles.row}`}>
      <div className={styles.copy}>
        <h2
          id="crumbs-promo-title"
          aria-label="Structs CRUMBS"
          className={`${landing.sectionTitle} ${styles.title}`}
        >
          Structs
          <span className={styles.tiles}>
            {TILES.map((letter) => (
              <span key={letter} className={styles.tile}>
                {letter}
              </span>
            ))}
          </span>
        </h2>
        <p className={styles.acronym}>Coding Riddles Using/Manipulating Basic Structures</p>
        <p className={styles.text}>Test your understanding of algorithms each day.</p>
      </div>
      <Link to="/crumbs" className={`${landing.primary} ${styles.action}`}>
        Play today’s crumb
        <ArrowRightIcon size={18} />
      </Link>
    </div>
  </section>
);

export default CrumbsPromo;

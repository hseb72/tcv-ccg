import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

// ── HELPERS SVG inline ───────────────────────────────────────────────────────

// Écu (bouclier) SVG minimaliste
function ShieldIcon({ color, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 24" fill="none">
      <path d="M11 1L2 5v7c0 5 4 9 9 11 5-2 9-6 9-11V5L11 1z" fill={color} stroke="rgba(0,0,0,0.35)" strokeWidth="1"/>
    </svg>
  );
}

// Épée SVG minimaliste
function SwordIcon({ size = 18, opacity = 0.25 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" style={{ opacity }}>
      <line x1="3" y1="17" x2="15" y2="5" stroke="#5a4020" strokeWidth="2" strokeLinecap="round"/>
      <line x1="11" y1="3" x2="17" y2="9" stroke="#5a4020" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="3" y1="14" x2="6" y2="17" stroke="#5a4020" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );
}

// Fleur de lys SVG (icône extension)
function ExtIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <ellipse cx="10" cy="4" rx="2.5" ry="4" fill="#c8a040"/>
      <ellipse cx="4" cy="12" rx="4" ry="2.5" fill="#c8a040"/>
      <ellipse cx="16" cy="12" rx="4" ry="2.5" fill="#c8a040"/>
      <ellipse cx="10" cy="14" rx="2" ry="3" fill="#c8a040"/>
      <rect x="9" y="5" width="2" height="9" rx="1" fill="#c8a040"/>
    </svg>
  );
}

// Icône plume (illustrateur)
function PenIcon({ size = 11 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none">
      <path d="M2 12L5 9l6-6 2 2-6 6-3 3z" stroke="#9a8060" strokeWidth="1" fill="none"/>
      <line x1="2" y1="12" x2="4" y2="10" stroke="#9a8060" strokeWidth="1"/>
    </svg>
  );
}

// Icône copyright
function CopyIcon({ size = 11 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="6" stroke="#9a8060" strokeWidth="1"/>
      <path d="M9 5.5C8.4 4.9 7.7 4.5 7 4.5c-1.7 0-3 1.3-3 3s1.3 3 3 3c.7 0 1.4-.4 2-1" stroke="#9a8060" strokeWidth="1" fill="none" strokeLinecap="round"/>
    </svg>
  );
}

// ── DONNÉES RARETÉ ───────────────────────────────────────────────────────────
const RARITY_BORDER = {
  common:    { outer: '#b8a888', inner: '#d4c4a0' },
  rare:      { outer: '#5080c0', inner: '#7aaard0'.replace('aaar','aa') },
  epic:      { outer: '#8050b0', inner: '#a070d0' },
  legendary: { outer: '#c89020', inner: '#e0b040' },
};
// fix typo
RARITY_BORDER.rare.inner = '#7aaad0';

// ── COMPOSANT PRINCIPAL ──────────────────────────────────────────────────────
export default function Card({
  card, onClick,
  selected = false, onBoard = false,
  horizontal = false,          // carte posée à l'horizontale (rotation 90°)
  canAttack = false, isTarget = false,
  disabled = false,
}) {
  if (!card) return null;

  const isHidden = card.type === 'hidden';
  const rb = RARITY_BORDER[card.rarity] || RARITY_BORDER.common;

  const outlineColor = selected ? '#fff'
    : isTarget   ? '#e74c3c'
    : canAttack  ? '#2ecc71'
    : 'transparent';

  const W = onBoard ? 86 : 160;

  // En mode horizontal, la carte fait W de large mais occupe H de large visuellement
  // On enveloppe dans un conteneur aux dimensions inversées
  const CARD_H = Math.round(W * 1.4); // ratio ≈ 63×88mm

  const physique  = card.currentAttack  ?? card.attack  ?? 0;
  const psychique = card.currentDefense ?? card.defense ?? 0;
  const vitesse   = card.currentHp      ?? card.hp      ?? 0;
  const salaire   = card.cost ?? 0;

  let skills = [];
  if (card.skills) {
    try { skills = typeof card.skills === 'string' ? JSON.parse(card.skills) : card.skills; } catch {}
  } else {
    if (card.description) skills = buildDemoSkills(card);
  }

  // ── PRÉVISUALISATION ─────────────────────────────────────────────────────
  const hoverTimerRef = useRef(null);
  const cardRef       = useRef(null);
  const [preview, setPreview] = useState(null); // { x, y } position écran

  function handleMouseEnter(e) {
    if (isHidden) return;
    const rect = e.currentTarget.getBoundingClientRect();
    hoverTimerRef.current = setTimeout(() => {
      // Calculer la position optimale (éviter les bords d'écran)
      const PREVIEW_W = 320;
      const PREVIEW_H = 448;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let x = rect.right + 12;
      let y = rect.top;
      if (x + PREVIEW_W > vw - 8) x = rect.left - PREVIEW_W - 12;
      if (y + PREVIEW_H > vh - 8) y = vh - PREVIEW_H - 8;
      if (y < 8) y = 8;
      setPreview({ x, y });
    }, 1000);
  }

  function handleMouseLeave() {
    clearTimeout(hoverTimerRef.current);
    setPreview(null);
  }

  useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

  return (
    <>
      {/* Conteneur externe : dimensions inversées quand horizontal */}
      <div
        style={horizontal ? {
          width:  CARD_H,   // la hauteur de la carte devient la largeur du conteneur
          height: W,        // la largeur de la carte devient la hauteur du conteneur
          position: 'relative', flexShrink: 0,
        } : { display: 'contents' }}
      >
      <div
        ref={cardRef}
        onClick={!disabled ? onClick : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{
          width: W, flexShrink: 0,
          outline: `2px solid ${outlineColor}`,
          outlineOffset: 2,
          borderRadius: 12,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.4 : 1,
          transform: horizontal
            ? `rotate(90deg) translateY(-${(CARD_H - W) / 2}px)`
            : selected ? 'translateY(-10px)' : 'none',
          transformOrigin: horizontal ? 'top left' : 'center',
          transition: 'transform .15s, outline-color .15s',
          userSelect: 'none', position: horizontal ? 'absolute' : 'relative',
          top: horizontal ? `${(W - CARD_H) / 2 + (CARD_H - W) / 2}px` : 'auto',
          left: horizontal ? `${(CARD_H - W) / 2}px` : 'auto',
        }}
      >
      {/* Cadre extérieur doré/coloré */}
      <div style={{
        background: `linear-gradient(160deg, ${rb.inner}, ${rb.outer}, ${rb.inner})`,
        borderRadius: 12, padding: '2px',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.15)',
      }}>
        {/* Fond parchemin général */}
        <div style={{
          borderRadius: 10, overflow: 'hidden',
          background: '#c8b898',
          display: 'flex', flexDirection: 'column',
        }}>

          {isHidden ? <HiddenFace h={onBoard ? 110 : 220} /> : (
            <>
              {/* ── EN-TÊTE ── */}
              <Header card={card} salaire={salaire} physique={physique} psychique={psychique} vitesse={vitesse} onBoard={onBoard} />

              {/* ── ILLUSTRATION ── */}
              <Art card={card} onBoard={onBoard} />

              {/* ── ZONE COMPÉTENCES (masquée sur board) ── */}
              {!onBoard && skills.length > 0 && (
                <SkillsZone skills={skills} />
              )}
              {!onBoard && skills.length === 0 && card.description && (
                <SimpleDesc text={card.description} />
              )}

              {/* ── PIED DE CARTE ── */}
              {!onBoard && (
                <Footer card={card} />
              )}
            </>
          )}
        </div>
      </div>

      {/* Overlay réduit au silence */}
      {!isHidden && card.silenced && (
        <div style={{
          position: 'absolute', inset: 0, borderRadius: 10,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 22,
        }}>🔇</div>
      )}
    </div>

    {/* ── PRÉVISUALISATION TAILLE DOUBLE (portail) ─────────────────── */}
    {preview && createPortal(
      <CardPreview card={card} x={preview.x} y={preview.y} />,
      document.body
    )}
    </div>   {/* fin conteneur horizontal */}
    </>
  );
}

// ── PRÉVISUALISATION TAILLE DOUBLE ───────────────────────────────────────────
// Rendu en position fixe via portail, taille 2× (320px de large)
function CardPreview({ card, x, y }) {
  const rb = RARITY_BORDER[card.rarity] || RARITY_BORDER.common;

  const physique  = card.currentAttack  ?? card.attack  ?? 0;
  const psychique = card.currentDefense ?? card.defense ?? 0;
  const vitesse   = card.currentHp      ?? card.hp      ?? 0;
  const salaire   = card.cost ?? 0;

  let skills = [];
  if (card.skills) {
    try { skills = typeof card.skills === 'string' ? JSON.parse(card.skills) : card.skills; } catch {}
  } else if (card.description) {
    skills = buildDemoSkills(card);
  }

  return (
    <div style={{
      position: 'fixed', left: x, top: y, zIndex: 9999,
      width: 320,
      pointerEvents: 'none',   // ne bloque pas les events souris
      animation: 'ccg-preview-in 0.15s ease-out',
      filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.8))',
      fontFamily: 'Georgia, serif',
    }}>
      <style>{`
        @keyframes ccg-preview-in {
          from { opacity: 0; transform: scale(0.92); }
          to   { opacity: 1; transform: scale(1); }
        }
      `}</style>

      <div style={{
        background: `linear-gradient(160deg, ${rb.inner}, ${rb.outer}, ${rb.inner})`,
        borderRadius: 16, padding: '3px',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.2)',
      }}>
        <div style={{ borderRadius: 14, overflow: 'hidden', background: '#c8b898', display: 'flex', flexDirection: 'column' }}>

          {/* EN-TÊTE */}
          <div style={{
            background: 'linear-gradient(180deg,#f0e8d0,#e0d0b0)',
            borderBottom: '1px solid #b0986a',
            padding: '8px 12px',
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            {/* Cercle salaire */}
            <div style={{
              width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
              background: 'radial-gradient(circle at 35% 35%, #f0c840, #b07808)',
              border: '2px solid #806008',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 20, fontWeight: 700, color: '#fff',
              textShadow: '0 1px 3px rgba(0,0,0,0.5)',
            }}>{salaire}</div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#1a0e00', lineHeight: 1.2 }}>{card.name}</div>
              <div style={{ fontSize: 11, color: '#5a4020', fontStyle: 'italic' }}>
                {card.subtype || (card.type === 'creature' ? 'Personne' : card.type === 'spell' ? 'Sort' : 'Artefact')}
              </div>
            </div>

            {/* Écus stats */}
            <div style={{ display: 'flex', gap: 5 }}>
              <BigShield value={physique}  color="#8b1a1a" />
              <BigShield value={psychique} color="#1a3a8b" />
              <BigShield value={vitesse}   color="#1a6b1a" />
            </div>
          </div>

          {/* ILLUSTRATION */}
          <div style={{
            width: '100%', height: 180, position: 'relative', overflow: 'hidden',
            background: card.type === 'creature'
              ? 'linear-gradient(180deg,#2a3a4a,#1a2a3a)'
              : card.type === 'spell'
                ? 'linear-gradient(180deg,#2a1a3a,#1a0a2a)'
                : 'linear-gradient(180deg,#3a2a1a,#2a1a0a)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 80,
          }}>
            {card.image_url
              ? <img src={card.image_url} alt={card.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : { creature: '⚔️', spell: '✨', artifact: '🛡️' }[card.type] || '?'
            }
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 32, background: 'linear-gradient(transparent,rgba(0,0,0,0.35))' }} />
          </div>

          {/* COMPÉTENCES */}
          {skills.length > 0 ? (
            <div style={{ background: 'linear-gradient(180deg,#e8d8b8,#d8c8a0)', borderTop: '1px solid #b09870' }}>
              {skills.map((skill, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <div style={{ height: 1, background: 'linear-gradient(90deg,transparent,#b09870,transparent)', margin: '0 12px' }} />}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '9px 12px' }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: '50%', flexShrink: 0, marginTop: 1,
                      background: 'radial-gradient(circle at 35% 35%, #3a5a9a, #1a3a7a)',
                      border: '2px solid #0a2a6a',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 14, fontWeight: 700, color: '#fff', fontFamily: 'sans-serif',
                    }}>{skill.level}</div>
                    <div style={{ flex: 1, fontSize: 12, color: '#2a1a08', lineHeight: 1.45 }}>
                      <span style={{ fontWeight: 700 }}>{skill.name}</span>
                      {skill.desc && <span style={{ fontStyle: 'italic' }}> ({skill.desc})</span>}
                    </div>
                    <SwordIcon size={22} opacity={0.2} />
                  </div>
                </React.Fragment>
              ))}
            </div>
          ) : card.description ? (
            <div style={{
              background: 'linear-gradient(180deg,#e8d8b8,#d8c8a0)',
              borderTop: '1px solid #b09870',
              padding: '10px 12px', minHeight: 60,
              fontSize: 12, color: '#2a1a08', lineHeight: 1.5, fontStyle: 'italic',
            }}>
              {card.description}
            </div>
          ) : null}

          {/* PIED */}
          <div style={{
            background: 'linear-gradient(180deg,#2a2010,#1a1408)',
            padding: '5px 10px',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            <ExtIcon size={16} />
            <span style={{ fontSize: 10, fontWeight: 700, color: '#c8a040', fontFamily: 'sans-serif', letterSpacing: '0.5px' }}>
              {card.extension || 'CCG'} | {(card.id || '000').replace('card_', '').padStart(3, '0')}
            </span>
            <div style={{ flex: 1 }} />
            <PenIcon size={12} />
            <span style={{ fontSize: 9, color: '#a08060', fontFamily: 'sans-serif' }}>{card.artist || 'Artiste inconnu'}</span>
            <div style={{ flex: 1 }} />
            <CopyIcon size={12} />
            <span style={{ fontSize: 9, color: '#a08060', fontFamily: 'sans-serif' }}>crealcs</span>
          </div>

        </div>
      </div>
    </div>
  );
}

function BigShield({ value, color }) {
  return (
    <div style={{ position: 'relative', width: 32, height: 36, flexShrink: 0 }}>
      <svg width="32" height="36" viewBox="0 0 22 24" fill="none">
        <path d="M11 1L2 5v7c0 5 4 9 9 11 5-2 9-6 9-11V5L11 1z" fill={color} stroke="rgba(0,0,0,0.35)" strokeWidth="1"/>
      </svg>
      <span style={{
        position: 'absolute', inset: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 13, fontWeight: 700, color: '#fff',
        fontFamily: 'sans-serif', paddingTop: 2,
        textShadow: '0 1px 2px rgba(0,0,0,0.6)',
      }}>{value}</span>
    </div>
  );
}

// ── EN-TÊTE ──────────────────────────────────────────────────────────────────
function Header({ card, salaire, physique, psychique, vitesse, onBoard }) {
  return (
    <div style={{
      background: 'linear-gradient(180deg,#f0e8d0,#e0d0b0)',
      borderBottom: '1px solid #b0986a',
      padding: onBoard ? '3px 4px' : '5px 7px',
      display: 'flex', alignItems: 'center', gap: onBoard ? 3 : 5,
    }}>
      {/* Cercle salaire (or) */}
      <div style={{
        width: onBoard ? 18 : 28, height: onBoard ? 18 : 28,
        borderRadius: '50%', flexShrink: 0,
        background: 'radial-gradient(circle at 35% 35%, #f0c840, #b07808)',
        border: '1.5px solid #806008',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: onBoard ? 9 : 14, fontWeight: 700, color: '#fff',
        fontFamily: 'Georgia, serif',
        textShadow: '0 1px 2px rgba(0,0,0,0.5)',
      }}>
        {salaire}
      </div>

      {/* Nom + sous-type */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: onBoard ? 7 : 12, fontWeight: 700,
          color: '#1a0e00', fontFamily: 'Georgia, serif',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          lineHeight: 1.2,
        }}>
          {card.name}
        </div>
        {!onBoard && card.description && (
          <div style={{ fontSize: 8, color: '#5a4020', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
            {card.subtype || (card.type === 'creature' ? 'Personne' : card.type === 'spell' ? 'Sort' : 'Artefact')}
          </div>
        )}
      </div>

      {/* Écus stats (masqués sur board pour gain de place) */}
      {!onBoard && (
        <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
          <StatShield value={physique}  color="#8b1a1a" iconColor="#c0392b" label="PHY" />
          <StatShield value={psychique} color="#1a3a8b" iconColor="#2980b9" label="PSY" />
          <StatShield value={vitesse}   color="#1a6b1a" iconColor="#27ae60" label="VIT" />
        </div>
      )}
      {onBoard && (
        <div style={{ display: 'flex', gap: 2 }}>
          <MiniStat value={physique}  bg="#8b1a1a" />
          <MiniStat value={psychique} bg="#1a3a8b" />
          <MiniStat value={vitesse}   bg="#1a6b1a" />
        </div>
      )}
    </div>
  );
}

function StatShield({ value, color, label }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
      <div style={{ position: 'relative', width: 22, height: 24 }}>
        <ShieldIcon color={color} size={22} />
        <span style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 9, fontWeight: 700, color: '#fff',
          fontFamily: 'sans-serif', paddingTop: 1,
          textShadow: '0 1px 2px rgba(0,0,0,0.6)',
        }}>{value}</span>
      </div>
    </div>
  );
}

function MiniStat({ value, bg }) {
  return (
    <div style={{
      width: 14, height: 14, borderRadius: '50%',
      background: bg, display: 'flex',
      alignItems: 'center', justifyContent: 'center',
      fontSize: 8, fontWeight: 700, color: '#fff',
      fontFamily: 'sans-serif', border: '1px solid rgba(0,0,0,0.3)',
    }}>{value}</div>
  );
}

// ── ILLUSTRATION ─────────────────────────────────────────────────────────────
const ART_BG = {
  creature: 'linear-gradient(180deg,#2a3a4a,#1a2a3a)',
  spell:    'linear-gradient(180deg,#2a1a3a,#1a0a2a)',
  artifact: 'linear-gradient(180deg,#3a2a1a,#2a1a0a)',
};
const ART_EMOJI = { creature: '⚔️', spell: '✨', artifact: '🛡️' };

function Art({ card, onBoard }) {
  const h = onBoard ? 52 : 110;
  return (
    <div style={{
      width: '100%', height: h, position: 'relative', overflow: 'hidden',
      background: ART_BG[card.type] || ART_BG.creature,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {card.image_url
        ? <img src={card.image_url} alt={card.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <span style={{ fontSize: onBoard ? 28 : 52 }}>{ART_EMOJI[card.type] || '?'}</span>
      }
      {/* Dégradé bas vers parchemin */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: 20,
        background: 'linear-gradient(transparent,rgba(0,0,0,0.35))',
      }} />
      {/* Dégradé haut léger */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: 12,
        background: 'linear-gradient(rgba(0,0,0,0.2),transparent)',
      }} />
    </div>
  );
}

// ── ZONE COMPÉTENCES ─────────────────────────────────────────────────────────
function SkillsZone({ skills }) {
  return (
    <div style={{ background: 'linear-gradient(180deg,#e8d8b8,#d8c8a0)', borderTop: '1px solid #b09870' }}>
      {skills.map((skill, i) => (
        <React.Fragment key={i}>
          {i > 0 && (
            <div style={{
              height: 1,
              background: 'linear-gradient(90deg,transparent,#b09870,transparent)',
              margin: '0 8px',
            }} />
          )}
          <SkillRow skill={skill} />
        </React.Fragment>
      ))}
    </div>
  );
}

function SkillRow({ skill }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 7,
      padding: '6px 8px 6px 7px',
    }}>
      {/* Niveau (cercle bleu foncé) */}
      <div style={{
        width: 20, height: 20, borderRadius: '50%', flexShrink: 0, marginTop: 1,
        background: 'radial-gradient(circle at 35% 35%, #3a5a9a, #1a3a7a)',
        border: '1.5px solid #0a2a6a',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 10, fontWeight: 700, color: '#fff',
        fontFamily: 'sans-serif',
        textShadow: '0 1px 2px rgba(0,0,0,0.5)',
      }}>
        {skill.level}
      </div>

      {/* Texte */}
      <div style={{ flex: 1, fontSize: 8.5, color: '#2a1a08', lineHeight: 1.4, fontFamily: 'Georgia, serif' }}>
        <span style={{ fontWeight: 700, fontStyle: 'normal' }}>{skill.name}</span>
        {skill.desc && (
          <span style={{ fontStyle: 'italic' }}> ({skill.desc})</span>
        )}
      </div>

      {/* Icône épée (watermark) */}
      <div style={{ flexShrink: 0, marginTop: 2 }}>
        <SwordIcon size={16} opacity={0.22} />
      </div>
    </div>
  );
}

// ── DESCRIPTION SIMPLE (sort / artefact) ─────────────────────────────────────
function SimpleDesc({ text }) {
  return (
    <div style={{
      background: 'linear-gradient(180deg,#e8d8b8,#d8c8a0)',
      borderTop: '1px solid #b09870',
      padding: '7px 9px', minHeight: 48,
      fontSize: 8.5, color: '#2a1a08', lineHeight: 1.45,
      fontFamily: 'Georgia, serif', fontStyle: 'italic',
    }}>
      {text}
    </div>
  );
}

// ── PIED DE CARTE ────────────────────────────────────────────────────────────
function Footer({ card }) {
  const ext = card.extension || 'CCG';
  const num = (card.id || '000').replace('card_', '').padStart(3, '0');
  const artist = card.artist || 'Artiste inconnu';

  return (
    <div style={{
      background: 'linear-gradient(180deg,#2a2010,#1a1408)',
      padding: '4px 7px',
      display: 'flex', alignItems: 'center', gap: 5,
    }}>
      {/* Icône extension */}
      <ExtIcon size={13} />

      {/* Trigramme + numéro */}
      <span style={{
        fontSize: 8, fontWeight: 700, color: '#c8a040',
        fontFamily: 'sans-serif', letterSpacing: '0.5px', whiteSpace: 'nowrap',
      }}>
        {ext} | {num}
      </span>

      {/* Séparateur */}
      <div style={{ flex: 1 }} />

      {/* Icône plume + artiste */}
      <PenIcon size={10} />
      <span style={{
        fontSize: 7, color: '#a08060', fontFamily: 'sans-serif', whiteSpace: 'nowrap',
        overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 60,
      }}>
        {artist}
      </span>

      {/* Séparateur */}
      <div style={{ flex: 1 }} />

      {/* Copyright */}
      <CopyIcon size={10} />
      <span style={{ fontSize: 7, color: '#a08060', fontFamily: 'sans-serif', whiteSpace: 'nowrap' }}>
        crealcs
      </span>
    </div>
  );
}

// ── DOS DE CARTE ─────────────────────────────────────────────────────────────
function HiddenFace({ h }) {
  return (
    <div style={{
      height: h,
      background: 'linear-gradient(160deg,#0d1b2a,#1a2a3a,#0d1b2a)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        width: '70%', height: '70%', borderRadius: 6,
        border: '1px solid rgba(200,160,64,0.3)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: h > 150 ? 28 : 18, color: 'rgba(200,160,64,0.2)',
      }}>🛡</div>
    </div>
  );
}

// ── GÉNÉRATION DE SKILLS DE DÉMO ─────────────────────────────────────────────
// Pour les cartes existantes qui n'ont pas encore de skills JSON
function buildDemoSkills(card) {
  if (card.type !== 'creature') return [];
  const atk = card.attack || 0;
  const def = card.defense || 0;
  return [
    { level: 1, name: 'Niveau 1', desc: card.description },
    { level: 2, name: 'Champion', desc: `+1 physique et psychique` },
    { level: 3, name: 'Héros',    desc: `+2 physique et psychique` },
  ];
}
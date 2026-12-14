"use client";

import { useEffect } from "react";

/**
 * Lecteur d'un épisode Ponda : la miniature reste une image tant qu'on ne
 * clique pas. Le lecteur YouTube (plusieurs centaines de Ko de scripts) ne se
 * charge qu'à la demande, déjà lancé. Sans JavaScript, la miniature ouvre la
 * vidéo sur YouTube.
 */
export default function PondaPlayer() {
    useEffect(() => {
        const links = [...document.querySelectorAll<HTMLAnchorElement>(".post-content .ponda-yt[data-yt]")];
        const onClick = (e: MouseEvent) => {
            const link = e.currentTarget as HTMLAnchorElement;
            const id = link.dataset.yt || "";
            // L'identifiant est revérifié ici (jamais repris tel quel dans l'adresse)
            if (!/^[\w-]{11}$/.test(id)) return;
            e.preventDefault();
            const frame = document.createElement("iframe");
            frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
            frame.title = "Vidéo du live";
            frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
            frame.setAttribute("allowfullscreen", "");
            frame.className = "ponda-yt-frame";
            link.replaceWith(frame);
        };
        for (const l of links) l.addEventListener("click", onClick);
        return () => {
            for (const l of links) l.removeEventListener("click", onClick);
        };
    }, []);
    return null;
}

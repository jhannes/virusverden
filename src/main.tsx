import { createRoot } from "react-dom/client";
import { Feature, Map, MapBrowserEvent, Overlay, View } from "ol";

import "./application.css";
import "ol/ol.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGeographic } from "ol/proj.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import { GeoJSON } from "ol/format.js";
import { MultiPolygon, Point, Polygon } from "ol/geom.js";
import type { Coordinate } from "ol/coordinate.js";
import { Fill, Stroke, Style } from "ol/style.js";
import CircleStyle from "ol/style/Circle.js";
import TileLayer from "ol/layer/Tile.js";
import { OSM } from "ol/source.js";
import { type Geom, intersection } from "polygon-clipping";

useGeographic();

const backgroundLayer = new TileLayer({ source: new OSM({}) });
const countrySource = new VectorSource({
  url: "/geojson/verden.geojson",
  format: new GeoJSON(),
});
const countryLayer = new VectorLayer({
  source: countrySource,
  style: (feature) => {
    return new Style({
      stroke: new Stroke({ color: "black", width: 2 }),
      fill: new Fill({
        color: `rgb(255 255 255 / 5%)`,
      }),
    });
  },
});

const gridSource = new VectorSource();
const gridLayer = new VectorLayer({
  source: gridSource,
  style: (feature) => {
    const { smitteantall } = feature.getProperties();
    const saturation = Math.min(smitteantall || 0, 160) / 2 + 1;
    return new Style({
      fill: smitteantall
        ? new Fill({
            color: `rgb(255 128 128 / ${saturation}%)`,
          })
        : undefined,
    });
  },
});

countrySource.on("featuresloadend", () => {
  const grid = new Array<Feature>();
  for (let x = -180; x < 180; x += 2) {
    for (let y = -90; y < 90; y += 2) {
      const rute = new Polygon([
        [
          [x, y],
          [x + 2, y],
          [x + 2, y + 2],
          [x, y + 2],
          [x, y],
        ],
      ]);

      for (const country of countrySource.getFeaturesInExtent(
        rute.getExtent(),
      )) {
        const geometry = intersection(
          (country.getGeometry() as Polygon).getCoordinates() as Geom,
          rute.getCoordinates() as Geom,
        );
        grid.push(
          new Feature({
            smitteantall: 0,
            geometry: new MultiPolygon(geometry),
          }),
        );
      }
    }
  }
  gridSource.addFeatures(grid);
});

const map = new Map({
  view: new View({
    center: [0, 20],
    zoom: 2.5,
  }),
});
const overlay = new Overlay({
  positioning: "bottom-center",
});

function VirusForm({
  valgtLand,
  onSubmitVirus,
}: {
  valgtLand: Feature;
  onSubmitVirus(virusName: string): void;
}) {
  const [virusNavn, setVirusNavn] = useState("");

  function handleSubmit(e: React.SubmitEvent) {
    e.preventDefault();
    onSubmitVirus(virusNavn);
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>Virus i {valgtLand.getProperties().name}</h2>
      <h3>Hva skal viruset hete?</h3>

      <div>
        <input
          autoFocus={true}
          value={virusNavn}
          onChange={(e) => setVirusNavn(e.target.value)}
        />
      </div>
      <div>
        <button disabled={virusNavn.length === 0}>OK</button>
      </div>
    </form>
  );
}

function VirusWorldMap({
  onSubmitVirus,
  virusNavn,
}: {
  onSubmitVirus: (v: string) => void;
  virusNavn: string | undefined;
}) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [fokusLand, setFokusLand] = useState<Feature>();
  const [valgtLand, setValgtLand] = useState<Feature>();
  const [smittePosisjon, setSmittePosisjon] = useState<Coordinate>();
  const [smitte, setSmitte] = useState(0);

  const smitteSource = useMemo(() => new VectorSource({}), []);
  const smitteLayer = useMemo(
    () =>
      new VectorLayer({
        source: smitteSource,
        style: (feature, resolution) => {
          return new Style({
            image: new CircleStyle({
              stroke: undefined,
              fill: new Fill({ color: "rgba(128, 0, 0, 0.5)" }),
              radius: 5000 / resolution,
            }),
          });
        },
      }),
    [smitteSource],
  );

  useEffect(() => {
    overlay.setElement(overlayRef.current!);

    map.setLayers([backgroundLayer, countryLayer, gridLayer, smitteLayer]);
    map.setTarget(mapRef.current!);
    map.on("pointermove", (e) => {
      const features = map.getFeaturesAtPixel(e.pixel);
      if (features.length === 1) {
        setFokusLand(features[0] as Feature);
        overlay.setPosition(e.coordinate);
      } else {
        setFokusLand(undefined);
        overlay.setPosition(undefined);
      }
    });
    map.addOverlay(overlay);
    smitteSource.on("addfeature", () =>
      setSmitte(smitteSource.getFeatures().length),
    );
    setInterval(() => {
      const smitteListe = smitteSource.getFeatures();
      const nySmitte = new Array<Feature>();
      console.log("Start smitte");
      const prikkerSomSkalFjernes = new Set<Feature>();
      for (const smitte of smitteListe) {
        const coordinates: Coordinate = (
          smitte.getGeometry() as Point
        ).getCoordinates();
        const newCoordinates = [
          coordinates[0]! + Math.random() - 0.5,
          coordinates[1]! + Math.random() - 0.5,
        ];

        const ruter = gridSource.getFeaturesAtCoordinate(
          newCoordinates,
        ) as Feature[];
        if (ruter.length > 0) {
          for (const rute of ruter) {
            const properties = rute.getProperties();
            const smitteantall = (properties.smitteantall || 0) + 1;
            rute.setProperties({ smitteantall });
            const smitteprikker: Set<Feature> =
              properties.smitteprikker || new Set<Feature>();
            if (smitteantall <= 100) {
              const feature = new Feature(new Point(newCoordinates));
              nySmitte.push(feature);
              smitteprikker.add(feature);
              rute.setProperties({ smitteprikker });
            } else {
              smitteprikker.forEach((p) => prikkerSomSkalFjernes.add(p));
            }
          }
        }
      }
      let smittetotal = 0;
      for (const rute of gridSource.getFeatures()) {
        const properties = rute.getProperties();
        let smitteantall = (properties.smitteantall || 0) as number;
        smitteantall *= 1.5;
        smittetotal += smitteantall;
      }
      setSmitte(smittetotal);

      smitteSource.removeFeatures([...prikkerSomSkalFjernes]);
      smitteSource.addFeatures(nySmitte);
    }, 5000);
  }, []);
  function handleStartGame(e: MapBrowserEvent) {
    const features = map.getFeaturesAtPixel(e.pixel);
    if (features.length === 1) {
      setValgtLand(features[0] as Feature);
      setSmittePosisjon(e.coordinate);
      dialogRef.current!.showModal();
    } else {
      setValgtLand(undefined);
    }
  }
  useEffect(() => {
    if (!virusNavn) {
      map.on("click", handleStartGame);
    }
    return () => map.un("click", handleStartGame);
  }, [virusNavn]);

  const overlayRef = useRef<HTMLDivElement | null>(null);

  function handleSubmitVirus(virusNavn: string) {
    dialogRef.current?.close();

    const point = new Point(smittePosisjon!);
    const nySmitte = new Feature({ geometry: point });
    const ruter = gridSource.getFeaturesAtCoordinate(
      point.getCoordinates(),
    ) as Feature[];
    if (ruter.length > 0) {
      for (const rute of ruter) {
        const properties = rute.getProperties();
        const smitteantall = (properties.smitteantall || 0) + 1;
        rute.setProperties({ smitteantall });
        const smitteprikker: Set<Feature> =
          properties.smitteprikker || new Set<Feature>();
        smitteprikker.add(nySmitte);
        rute.setProperties({ smitteprikker });
      }
    }
    smitteSource.addFeature(nySmitte);
    onSubmitVirus(virusNavn);
    setValgtLand(undefined);
  }

  return (
    <div ref={mapRef}>
      <div ref={overlayRef}>{fokusLand?.getProperties().name}</div>
      <dialog ref={dialogRef}>
        {valgtLand && (
          <VirusForm valgtLand={valgtLand} onSubmitVirus={handleSubmitVirus} />
        )}
      </dialog>
      <footer
        style={{
          outline: "1px solid black",
          position: "absolute",
          right: 0,
          bottom: 0,
          zIndex: 2,
        }}
      >
        Smitte: {smitteSource.getFeatures().length}
      </footer>
    </div>
  );
}

function VirusButton() {
  return (
    <button style={{ background: "transparent" }}>
      <img height={"80px"} width={"80px"} src="/icon/virus-icon.svg" />
    </button>
  );
}

function Application() {
  const [virusNavn, setVirusNavn] = useState<string>();

  return (
    <>
      <header>
        <h1>Aleks sitt spill</h1>
      </header>
      <main style={{ position: "relative" }}>
        <VirusWorldMap
          virusNavn={virusNavn}
          onSubmitVirus={(s) => setVirusNavn(s)}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            padding: "1em",
            display: "flex",
            gap: "1em",
          }}
        >
          <div>{virusNavn}</div>
          <button
            style={{
              background: "transparent",
              fontSize: "3rem",
            }}
          >
            ⚙️
          </button>
          <VirusButton />
        </div>
      </main>
    </>
  );
}

createRoot(document.getElementById("app")!).render(<Application />);

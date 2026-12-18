using System;
using System.IO;
using System.Security.Cryptography;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace DeadlyRoads.UnityWeb
{
    // Editor-only adapter. The built player contains a baked Mesh, never the importer or fixture.
    public static class LowerGorgeParity
    {
        const string Input = "Assets/Editor/LowerGorgeMesh.json";
        const string FixtureHash = "8b2323b96f2234ae2f02617b015cb94c288ed95c0956049e92908bce9a490ead";
        const string SourceMeshHash = "4046015a7c7f61def8ddca4f29e1e292febab3533d2493019956889fda123a86";
        const string InputHash = "cca4a041ca3769f1ad8914758d9567b075e985c40a9cc3ac9152991a6ed2cf44";
        [Serializable]
        class Payload
        {
#pragma warning disable 0649 // JsonUtility populates the serialized fields.
            public int schema, vertexCount, triangleCount;
            public string segmentId, fixtureSha, sourceMeshSha;
            public float lengthM, spawnYawDeg;
            public Vector3[] vertices;
            public int[] triangles;
            public Vector3 spawnM;
#pragma warning restore 0649
        }

        static Mesh Read(out Payload p)
        {
            byte[] bytes = File.ReadAllBytes(Input);
            using (var sha = SHA256.Create())
                if (BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant() != InputHash)
                    throw new InvalidDataException("Unexpected payload bytes. Regenerate with prepare.py.");
            p = JsonUtility.FromJson<Payload>(System.Text.Encoding.UTF8.GetString(bytes));
            if (p == null || p.schema != 1 || p.segmentId != "seg-main-01" ||
                p.fixtureSha != FixtureHash || p.sourceMeshSha != SourceMeshHash ||
                p.lengthM != 1195 || p.vertexCount != 484 || p.triangleCount != 482 ||
                p.vertices == null || p.triangles == null || p.vertices.Length != p.vertexCount ||
                p.triangles.Length != 3 * p.triangleCount)
                throw new InvalidDataException("Lower Gorge import contract mismatch.");
            for (int i = 0; i < p.triangles.Length; i += 3)
            {
                int a = p.triangles[i], b = p.triangles[i+1], c = p.triangles[i+2];
                if ((uint)a >= p.vertices.Length || (uint)b >= p.vertices.Length || (uint)c >= p.vertices.Length ||
                    !(Vector3.Cross(p.vertices[b]-p.vertices[a], p.vertices[c]-p.vertices[a]).y > 0))
                    throw new InvalidDataException("Bad road face at " + i);
            }
            var mesh = new Mesh { name = "Lower Gorge surveyed road", vertices = p.vertices, triangles = p.triangles };
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        static string Bake()
        {
            Mesh mesh = Read(out Payload data);
            Shader shader = Shader.Find("Standard");
            if (shader == null) throw new InvalidOperationException("Use a Unity 6 Built-in Render Pipeline project.");
            Scene previous = SceneManager.GetActiveScene();
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
            try
            {
                if (!SceneManager.SetActiveScene(scene)) throw new IOException("Could not select the generated scene.");
                // Never overwrite anyone's scene or mesh on a repeat bake.
                string folder = AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets", "GeneratedParity"));
                if (string.IsNullOrEmpty(folder)) throw new IOException("Unable to create a fresh generated folder.");
                AssetDatabase.CreateAsset(mesh, folder + "/OriginalRoad.asset");
                var mat = new Material(shader) { name = "Survey gravel", color = new Color(.24f,.20f,.16f) };
                mat.SetFloat("_Glossiness", .12f);
                AssetDatabase.CreateAsset(mat, folder + "/SurveyGravel.mat");
                var road = new GameObject("Lower Gorge | surveyed edges");
                road.AddComponent<MeshFilter>().sharedMesh = mesh;
                road.AddComponent<MeshRenderer>().sharedMaterial = mat;
                road.AddComponent<MeshCollider>().sharedMesh = mesh;
                var spawn = new GameObject("Parity spawn | 20 m");
                spawn.transform.SetPositionAndRotation(data.spawnM, Quaternion.Euler(0, data.spawnYawDeg, 0));
                var camera = new GameObject("Route survey | not a driving camera").AddComponent<Camera>();
                camera.tag = "MainCamera";
                camera.transform.SetPositionAndRotation(data.spawnM + Vector3.up * 3f,
                    spawn.transform.rotation * Quaternion.Euler(5f, 0, 0));
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = new Color(.16f, .20f, .24f);
                camera.farClipPlane = 1500f;
                var sun = new GameObject("Survey key light").AddComponent<Light>();
                sun.type = LightType.Directional;
                sun.transform.rotation = Quaternion.Euler(45, -35, 0);
                sun.intensity = 1.25f;
                string scenePath = folder + "/LowerGorgeParity.unity";
                if (!EditorSceneManager.SaveScene(scene, scenePath))
                    throw new IOException("Unity did not save the parity scene.");
                Debug.Log("Saved static survey scene: " + scenePath);
                return scenePath;
            }
            finally
            {
                if (previous.IsValid() && previous.isLoaded) SceneManager.SetActiveScene(previous);
                EditorSceneManager.CloseScene(scene, true);
            }
        }

        [MenuItem("Deadly Roads/Parity/Bake Lower Gorge survey scene")]
        public static void BakeScene()
        {
            var asset = AssetDatabase.LoadAssetAtPath<SceneAsset>(Bake());
            EditorGUIUtility.PingObject(asset);
        }

        [MenuItem("Deadly Roads/Parity/Build static Web survey (local only)")]
        public static void BuildWeb()
        {
            if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL) ||
                EditorUserBuildSettings.activeBuildTarget != BuildTarget.WebGL)
                throw new InvalidOperationException("Select Web with Web Build Support before building; no automatic target switch.");
            string scenePath = Bake();
            string output = "Builds/Parity-" + Guid.NewGuid().ToString("N");
            BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { scenePath }, locationPathName = output,
                target = BuildTarget.WebGL, options = BuildOptions.None
            });
            if (report.summary.result != BuildResult.Succeeded) throw new IOException("Unity Web survey build failed.");
            Debug.Log("Local static survey, not a driving build: " + output);
        }
    }
}

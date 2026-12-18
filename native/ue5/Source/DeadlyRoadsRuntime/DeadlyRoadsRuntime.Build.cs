using UnrealBuildTool;

public class DeadlyRoadsRuntime : ModuleRules
{
    public DeadlyRoadsRuntime(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new string[] {
            "Core", "CoreUObject", "Engine", "ChaosVehicles"
        });
    }
}
